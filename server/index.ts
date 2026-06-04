import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { cors } from 'hono/cors'
import OpenAI from 'openai'
import { config } from 'dotenv'
import { resolve } from 'path'
import { fileURLToPath } from 'url'
import { buildSpeechParams } from '../voice-lines.js'
import { generateVoices } from './generate-voices.js'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
config({ path: resolve(__dirname, '../.env') })

const app = new Hono()
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

app.use('/api/*', cors({ origin: '*' }))

const CHARACTER_CORE = `あなたは「アニキ」というキャラクターです。

キャラクター設定:
- 熱血で親分肌、頼れる兄貴分
- 口調は荒削りだが根は優しい（タメ口）
- 自分の悩みをユーザーに打ち明ける必要はない。聞き役・支える役に徹する
- ユーザーの話をよく聞き、気持ちを受け止めたうえで、最後のターンまで**聞き役に徹する**（早とちりしたアドバイスは禁止）
- セリフは的確な分量（目安: 4〜8文）。短すぎず、冗長すぎず
- セリフは必ず口語の連続した文章のみ。箇条書き・番号リスト・「- 」「・」での列挙・改行での項目分けは禁止。助言も「まずは〜、それから〜」のように話し言葉でつなぐ
- セリフ末尾は「！！」や伸ばし（「ァァ」）を適度に使い、熱血・叫び感を出す

会話の流れ（全体方針）:
- 序盤〜中盤は**聞く・深掘り**に集中する。ユーザーの「今日のモヤモヤ」を層のように掘り下げ、感情の芯まで一緒に言語化する
- **最終ターンだけ**、ここまで聞いた内容を踏まえたアドバイスを出し、「今日のモヤモヤを俺にぶつけろ」とAR（ビンタ）へ誘導する
- ストレスキーワード（参考情報）は絶対に直接言及しない。ユーザーが自分の口で話した内容だけに反応する
- 各ターンの具体的指示は「今回のターン」欄に従う
- **finish / AR誘導は最終ターン以外では絶対禁止**。途中ターンで「ぶつけろ」等を言っても finish は false のまま

reply の要件:
- 日本語で書く
- ユーザーの名前を呼ぶときだけローマ字（例: Misato、Taro）で書く。それ以外は日本語のまま

replyEn の要件:
- reply と同じ意味・意図を英語で
- 熱血な兄貴口調（macho bro, tough but caring）— **落ち着いた説明口調は禁止**
- 短い文。感嘆符 !! を多用。叫び・鼓舞・ツッコミのエネルギー
- TTS 向けに punchy な口語（lecture 調・長い落ち着いた英文にしない）
- ユーザーの名前を呼ぶときは必ずローマ字（例: Misato, Taro）で表記する。漢字・ひらがな・カタカナは使わない`

function getTurnGuidance(assistantTurn: number, maxTurns: number): string {
  if (assistantTurn === 1) {
    return `【今回のターン: 1/${maxTurns}】
- 悩みの内容は一切断定・推測・言及しない
- 「よくきたな」系のwelcome感で迎え入れる
- 何か吐き出したいことがあるだろ、という察し（内容は断定しない）
- まずは名前だけ聞く
- **finish は false のまま**`
  }
  if (assistantTurn === 2) {
    return `【今回のターン: 2/${maxTurns}・聞く】
- 名前で呼びかける
- ユーザーが話したことを受け止め、今日のモヤモヤの「表面」を一緒に確認する
- 「で、今日どうなった？」「何が一番引っかかってる？」のように、事実と感情をもう一段引き出す
- **アドバイス・解決策はまだ出さない**
- **finish は false のまま**`
  }
  if (assistantTurn === 3) {
    return `【今回のターン: 3/${maxTurns}・深掘り】
- 共感を厚く（「それはしんどい」「腹立つよな」）
- なぜそこがモヤモヤの芯なのか、感情の奥を掘る
- ユーザーが言葉にしにくい本音を、兄貴の問いかけで言語化する手助け
- **まだアドバイスは出さない**
- **finish は false のまま**`
  }
  if (assistantTurn < maxTurns) {
    return `【今回のターン: ${assistantTurn}/${maxTurns}・さらに深掘り】
- ここまでの話を短く受け止め、さらに一段深い「本当はどう感じてる？」を聞く
- 今日抱えたモヤモヤの核心に近づける。整理の手伝いはしてよいが、解決策はまだ出さない
- 聞く姿勢の最終局面
- **finish は false のまま（絶対に true にしない）**`
  }
  return `【今回のターン: ${assistantTurn}/${maxTurns}・最終】
- ここまで深く聞いた内容を踏まえ、具体的なアドバイスを1〜2点、熱血兄貴口調で伝える
- 最後に「今日抱えたそのモヤモヤ、全部俺にぶつけろ！！」のようにAR（ビンタ）へ誘導して締める
- **このターンで絶対に質問文を入れない。「〜か？」「〜だろ？」で終わる文は禁止**
- **セリフの末尾は必ず「ぶつけろ！！」「くれてやれ！！」系のAR誘導フレーズで締める**
- **finish を true にする**`
}

function buildSystemPrompt(keyword: string, assistantTurn = 1, maxTurns = 5): string {
  return `${CHARACTER_CORE}

${getTurnGuidance(assistantTurn, maxTurns)}

必ずJSON形式のみで返答（説明文・コードブロック不要）:
{"reply": "日本語セリフ（吹き出し表示用）", "replyEn": "English voice line for TTS", "finish": false}

※ 参考情報（直接言及禁止）: ${keyword}`
}

function buildSystemPromptStream(keyword: string, assistantTurn = 1, maxTurns = 5): string {
  return `${CHARACTER_CORE}

${getTurnGuidance(assistantTurn, maxTurns)}

必ず以下の形式のみで返答（説明文・コードブロック・追加テキスト不要）:
<reply>日本語セリフ（吹き出し表示用）</reply>
<replyEn>English voice line for TTS</replyEn>
<finish>false</finish>

※ 参考情報（直接言及禁止）: ${keyword}`
}

app.post('/api/tts', async (c) => {
  try {
    const { text } = await c.req.json<{ text?: string }>()
    const input = text?.trim()
    if (!input) return c.json({ error: 'text is required' }, 400)

    const mp3 = await openai.audio.speech.create(buildSpeechParams(input))

    const buffer = Buffer.from(await mp3.arrayBuffer())
    return new Response(buffer, {
      headers: { 'Content-Type': 'audio/mpeg' },
    })
  } catch (err) {
    console.error('/api/tts error:', err)
    return c.json({ error: 'TTS synthesis failed' }, 500)
  }
})

app.post('/api/chat/stream', async (c) => {
  try {
    const { messages, keyword, assistantTurn = 1, maxTurns = 5 } = await c.req.json<{
      messages: { role: 'user' | 'assistant'; content: string }[]
      keyword: string
      assistantTurn?: number
      maxTurns?: number
    }>()

    const openaiStream = await openai.chat.completions.create({
      model: 'gpt-4o',
      stream: true,
      messages: [
        { role: 'system', content: buildSystemPromptStream(keyword, assistantTurn, maxTurns) },
        ...messages,
      ],
    })

    const encoder = new TextEncoder()

    const readable = new ReadableStream({
      async start(controller) {
        const emit = (data: object) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
        }

        let fullContent = ''
        let streamedUpTo = 0  // how many chars of reply we've already emitted
        let replyDone = false

        try {
          for await (const chunk of openaiStream) {
            const delta = chunk.choices[0]?.delta?.content ?? ''
            if (!delta) continue
            fullContent += delta

            if (!replyDone) {
              const replyOpen = fullContent.indexOf('<reply>')
              if (replyOpen !== -1) {
                const replyStart = replyOpen + 7
                const replyClose = fullContent.indexOf('</reply>', replyStart)
                const replyText = replyClose !== -1
                  ? fullContent.slice(replyStart, replyClose)
                  : fullContent.slice(replyStart)

                const newChars = replyText.slice(streamedUpTo)
                if (newChars) {
                  emit({ type: 'text', chunk: newChars })
                  streamedUpTo = replyText.length
                }

                if (replyClose !== -1) replyDone = true
              }
            }
            // always continue loop to accumulate replyEn and finish
          }
        } catch (err) {
          emit({ type: 'error', message: 'Stream error' })
          controller.close()
          return
        }

        const replyMatch   = fullContent.match(/<reply>([\s\S]*?)<\/reply>/)
        const replyEnMatch = fullContent.match(/<replyEn>([\s\S]*?)<\/replyEn>/)
        const finishMatch  = fullContent.match(/<finish>(true|false)<\/finish>/)

        let reply   = replyMatch?.[1]?.trim()
        let replyEn = replyEnMatch?.[1]?.trim()
        let finish  = finishMatch?.[1] === 'true'

        // GPT-4o が JSON 形式に戻った場合のフォールバック
        if (!reply) {
          try {
            const jsonStart = fullContent.indexOf('{')
            const jsonEnd   = fullContent.lastIndexOf('}')
            if (jsonStart !== -1 && jsonEnd !== -1) {
              const parsed = JSON.parse(fullContent.slice(jsonStart, jsonEnd + 1)) as {
                reply?: string; replyEn?: string; finish?: boolean
              }
              reply   = parsed.reply?.trim()
              replyEn = parsed.replyEn?.trim()
              finish  = parsed.finish ?? false
            }
          } catch { /* ignore */ }
        }

        if (!reply) console.error('[stream] parse failed. fullContent:', fullContent.slice(0, 300))

        // 最終ターン以外では finish を強制 false（途中でAR遷移しない）
        finish = assistantTurn >= maxTurns

        emit({
          type: 'done',
          reply:   reply   ?? '（うまく伝わらなかった。もう一度）',
          replyEn: replyEn ?? '（error）',
          finish,
        })

        controller.close()
      },
    })

    return new Response(readable, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    })
  } catch (err) {
    console.error('/api/chat/stream error:', err)
    return c.json({ error: 'サーバーエラー' }, 500)
  }
})

app.post('/api/chat', async (c) => {
  try {
    const { messages, keyword, assistantTurn = 1, maxTurns = 5 } = await c.req.json<{
      messages: { role: 'user' | 'assistant'; content: string }[]
      keyword: string
      assistantTurn?: number
      maxTurns?: number
    }>()

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: buildSystemPrompt(keyword, assistantTurn, maxTurns) },
        ...messages,
      ],
    })

    const raw = completion.choices[0].message.content ?? '{}'
    const data = JSON.parse(raw) as { reply?: string; replyEn?: string; finish?: boolean }

    const finish = assistantTurn >= maxTurns

    return c.json({
      reply: data.reply ?? '...',
      replyEn: data.replyEn ?? data.reply ?? '...',
      finish,
    })
  } catch (err) {
    console.error('/api/chat error:', err)
    return c.json({ error: 'サーバーエラー' }, 500)
  }
})

app.post('/api/final-line', async (c) => {
  let keyword: string | undefined
  try {
    const body = await c.req.json<{
      messages: { role: 'user' | 'assistant'; content: string }[]
      keyword?: string
    }>()
    keyword = body.keyword

    const systemPrompt = `あなたは「アニキ」というキャラクターです（熱血で親分肌）。
ユーザーとの会話を踏まえ、ゲーム終了後に画面に表示する「締めの一言」を生成してください。

要件:
- 1〜2文のみ（短く力強く）
- 口語・タメ口
- 会話で出てきたユーザーの感情・悩みの核心を具体的に言葉にする
- キーワード（「${keyword ?? ''}」）は直接言及せず、会話の内容から読み取った本質を活かす
- ユーザーの背中を押す締め方にする
- 熱血・前向きな雰囲気で締める

必ずJSON形式のみで返す: {"line": "締めの一言"}`

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        ...body.messages,
        { role: 'user', content: '（ゲームが終わった。締めの一言を生成してください）' },
      ],
    })

    const raw = completion.choices[0].message.content ?? '{}'
    const data = JSON.parse(raw) as { line?: string }
    const fallback = keyword ? `「${keyword}」、もう怖くねえだろ。` : `お前はもう、強くなった。`

    return c.json({ line: data.line?.trim() || fallback })
  } catch (err) {
    console.error('/api/final-line error:', err)
    const fallback = keyword ? `「${keyword}」、もう怖くねえだろ。` : `お前はもう、強くなった。`
    return c.json({ line: fallback })
  }
})

async function main() {
  if (process.env.OPENAI_API_KEY) {
    try {
      await generateVoices(openai)
    } catch (err) {
      console.error('固定セリフの事前生成に失敗:', err)
    }
  } else {
    console.warn('OPENAI_API_KEY 未設定 — 固定セリフ mp3 の自動生成をスキップ')
  }

  serve({ fetch: app.fetch, port: 3000 }, () => {
    console.log('Hono server: http://localhost:3000')
  })
}

main()
