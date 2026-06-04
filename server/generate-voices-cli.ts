import OpenAI from 'openai'
import { config } from 'dotenv'
import { resolve } from 'path'
import { fileURLToPath } from 'url'
import { generateVoices } from './generate-voices.js'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
config({ path: resolve(__dirname, '../.env') })

if (!process.env.OPENAI_API_KEY) {
  console.error('OPENAI_API_KEY が .env にありません')
  process.exit(1)
}

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
await generateVoices(openai)
console.log('完了')
