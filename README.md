# Slap AR — 逆イノキ・ビンタAR 〜喝・筋肉・ストレス退散〜

ストレスのキーワードを入力すると、**超マッチョなアニキ**が登場。まず音声でAIと会話し、心が整ったらARモードへ。カメラの前で往復ビンタを叩き、喝メーターを満タンにすると昇天して浄化完了。展示向けプロトタイプ。

---

## 体験の流れ

```
input.html          index.html
（キーワード入力）    ├─ Phase 1: チャット（3Dステージ + 音声会話）
                    └─ Phase 2: ARビンタ（カメラ + 手検出 + 漫画エフェクト）
```

1. 来場者がストレスのキーワードを入力（例：「理不尽な上司」）
2. **Phase 1** — アニキが3Dで登場。マイクで話しかけると GPT-4o が返答（最大5ターン前後）。聞き役として共感・助言し、締めで「俺に思いをぶつけろ！」
3. **Phase 2** — Webカメラ映像の上にアニキをAR配置。手のひらビンタを検出してヒット → 漫画エフェクト・喝メーター上昇
4. 喝メーター満タンでアニキ昇天 → 浄化完了
5. 白画面フェードとともに、AIが会話を踏まえた締めの一言を表示

---

## 技術スタック

| 役割 | 技術 |
|------|------|
| フロント開発 | Vite 6 |
| 3D | Three.js + GLTFLoader |
| 手の検出 | MediaPipe HandLandmarker |
| 漫画エフェクト・喝メーター | Canvas 2D + DOM (`effects.js`）/ glassmorphism UI・パーセント表示・pumped演出 |
| AIチャット / TTS API | Hono（Node, port 3000）+ OpenAI GPT-4o / TTS |
| 固定セリフ再生 | 事前生成 mp3（`public/sounds/`）→ キャッシュ優先 |
| TTS失敗時 | Web Audio プクプク声（`ac-voice.js`） |
| 音声入力 | Web Speech API |
| セッション | `localStorage`（キーワード `slap-ar-keyword`） |

---

## 必要な環境

- Node.js **v20+**（v22 推奨）
- **pnpm**（`packageManager` 指定あり）
- Google Chrome または Edge（最新版）
- USBウェブカメラ・スピーカー（ARフェーズ用）
- **OpenAI APIキー**（チャット・TTS・固定セリフ生成）

---

## セットアップ

```bash
cd slap-ar
pnpm install
cp .env.example .env
# .env に OPENAI_API_KEY を設定
pnpm dev
```

- **Vite**: http://localhost:5174
- **Hono API**: http://localhost:3000（Vite が `/api` をプロキシ）

### ブラウザで開く

```
http://localhost:5174/input.html
```

キーワード送信後、自動で `index.html` へ遷移（チャット → AR）。

### npm スクリプト

| コマンド | 説明 |
|----------|------|
| `pnpm dev` | Vite + Hono を並列起動 |
| `pnpm dev:front` | Vite のみ |
| `pnpm dev:server` | Hono のみ |
| `pnpm generate:voices` | 固定セリフ mp3 を手動再生成 |
| `pnpm build` | 本番ビルド（`dist/`） |
| `pnpm preview` | ビルド成果物のプレビュー |

`pnpm dev` 起動時、APIキーがあれば不足している固定セリフ mp3 を自動生成（既存ファイルはスキップ）。

---

## フォルダ構成

```
slap-ar/
├── index.html          # 体験本体（チャット + AR）
├── input.html          # キーワード入力
├── main.js             # Three.js・チャット・AR・手検出のメインロジック
├── effects.js          # 漫画エフェクト・喝メーター
├── input.js            # 入力フォーム → localStorage → index へ遷移
├── voice-lines.ts      # 固定セリフ・TTS設定（フロント/サーバー共有）
├── tts-voice.js        # mp3キャッシュ優先 → /api/tts
├── ac-voice.js         # TTS失敗時フォールバック
├── style.css
├── vite.config.js
├── package.json
├── .env.example
├── server/
│   ├── index.ts              # /api/chat, /api/chat/stream, /api/tts, /api/final-line
│   ├── generate-voices.ts    # 固定セリフ一括生成
│   └── generate-voices-cli.ts
└── public/
    ├── models/aniki.glb      # アニキ3Dモデル
    └── sounds/               # ビンタSE + 事前生成ボイス
```

> 過去の README にあった `chat.html` / `character.js` は **未使用**。チャットUIとキャラ制御はすべて `index.html` / `main.js` に統合済み。

---

## API

| メソッド | パス | 説明 |
|----------|------|------|
| POST | `/api/chat` | `{ messages, keyword }` → `{ reply, replyEn, finish }` |
| POST | `/api/chat/stream` | `/api/chat` のストリーミング版（SSE） |
| POST | `/api/tts` | `{ text }` → `audio/mpeg` |
| POST | `/api/final-line` | `{ messages, keyword }` → `{ line }` 会話履歴を踏まえた締めの一言をAI生成 |

---

## ボイス

| 設定 | 値（`voice-lines.ts`） |
|------|------------------------|
| モデル | `gpt-4o-mini-tts` |
| 声 | `echo` |
| 表示 | 日本語（`ja`） / 再生 | 英語（`en`） |

固定セリフの一覧・ファイル名は `VOICE_LINES` を参照。AR中のランダムビンタ返答などは `VOICES_SLAP_EN` 等を利用。

---

## 3Dモデル

`public/models/aniki.glb` に GLB を配置する。

1. [Mixamo](https://mixamo.com) などでキャラ＋アイドルアニメを取得
2. Blender で **glTF 2.0 (.glb)** エクスポート
3. `public/models/aniki.glb` に置く

ボーン名はモデル依存。開発時は `main.js` の `traverse` で `child.name` を確認（Mixamo なら `mixamorigHead` など）。

---

## 展示当日の手順

1. PC・カメラ・モニター・スピーカーを接続
2. `.env` の `OPENAI_API_KEY` を確認
3. `pnpm dev` で Vite と Hono が両方起動していることを確認
4. Chrome で `http://localhost:5174/input.html` を開き、モニターはフルスクリーン（F11）
5. カメラ前に立てるスペース（横幅 1m 以上）を確保
6. 音量・照明・ビンタ検出閾値を会場でテスト

終了後は `localStorage.clear()` で来場者データを削除。

---

## 注意事項

- **Chrome / Edge 推奨。** Safari は MediaPipe の WASM/GPU が不安定なことがある
- **照明** — 暗すぎると手検出精度が落ちる
- **スラップ閾値** — `main.js` の `Math.abs(vx) > 0.04` は距離・照明で要調整
- **ネットワーク** — AIチャット・動的TTSには会場Wi-Fiが必要
- **HTTPS** — 同一マシンの `localhost` では HTTP で可。別端末からカメラを使う場合は HTTPS 化を検討

---

## ライセンス

MIT
