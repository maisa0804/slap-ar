/** OpenAI TTS 設定・固定セリフ（表示=ja / 音声=en） */

export const TTS_CONFIG = {
  model: 'gpt-4o-mini-tts' as const,
  voice: 'echo' as const,
  speed: 1.32,
  instructions:
    'Speak like a fierce hot-blooded anime big brother coach. Intense, loud, passionate, and punchy. Shout with energy. Never calm, soft, or monotone.',
}

export const VOICE_LINES = {
  voice_amaeruna: { ja: '甘えるな！', en: "Don't go soft on me!!" },
  voice_motto: { ja: 'もっと来い！！', en: 'BRING IT ON!!' },
  voice_sonna: { ja: 'そんなもんか！！', en: "THAT'S ALL YOU GOT?!" },
  voice_mada: { ja: 'まだまだ！！', en: 'NOT EVEN CLOSE!!' },
  voice_iizo: { ja: 'いいぞ！！', en: "YEAH!! THAT'S IT!!" },
  voice_soreda: { ja: 'それだ！！', en: "THAT'S IT!!" },
  voice_halfway: {
    ja: 'まだまだ来い！！俺はまだまだ余裕だ！',
    en: "KEEP COMING!! I'm BARELY warmed up!!",
  },
  voice_finish: {
    ja: 'ナイス・ビンタァァッ！お前のストレス、俺が全部持っていってやるよ！',
    en: "NICE SLAP!! I'll take ALL your stress!!",
  },
  voice_ar_start: { ja: 'さあ、俺に思いをぶつけろ！！', en: 'COME ON!! Unload it ALL on me!!' },
} as const

/** 英語セリフ → キャッシュ mp3 パス（TTS 再生用） */
export const TEXT_TO_SOUND: Record<string, string> = Object.fromEntries(
  Object.entries(VOICE_LINES).map(([filename, line]) => [line.en, `/sounds/${filename}.mp3`]),
)

const SLAP_KEYS = [
  'voice_amaeruna',
  'voice_motto',
  'voice_sonna',
  'voice_mada',
  'voice_iizo',
  'voice_soreda',
] as const

export const VOICES_SLAP_EN = SLAP_KEYS.map((key) => VOICE_LINES[key].en)

export const VOICE_HALFWAY_EN = VOICE_LINES.voice_halfway.en
export const VOICE_FINISH_EN = VOICE_LINES.voice_finish.en
export const VOICE_AR_START_EN = VOICE_LINES.voice_ar_start.en

export function buildSpeechParams(input: string) {
  return {
    model: TTS_CONFIG.model,
    voice: TTS_CONFIG.voice,
    input,
    speed: TTS_CONFIG.speed,
    ...(TTS_CONFIG.instructions ? { instructions: TTS_CONFIG.instructions } : {}),
  }
}
