import fs from 'fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'
import type OpenAI from 'openai'
import { VOICE_LINES, buildSpeechParams } from '../voice-lines.js'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const SOUNDS_DIR = path.resolve(__dirname, '../public/sounds')

export async function generateVoices(openai: OpenAI) {
  await fs.mkdir(SOUNDS_DIR, { recursive: true })

  for (const [filename, line] of Object.entries(VOICE_LINES)) {
    const outPath = path.join(SOUNDS_DIR, `${filename}.mp3`)
    try {
      await fs.access(outPath)
      console.log(`skip: ${filename}.mp3（既存）`)
      continue
    } catch {
      /* 未生成 → 合成 */
    }

    const mp3 = await openai.audio.speech.create(buildSpeechParams(line.en))
    await fs.writeFile(outPath, Buffer.from(await mp3.arrayBuffer()))
    console.log(`生成: ${filename}.mp3`)
  }
}
