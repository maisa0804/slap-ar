/** どうぶつの森風プクプク声（Web Audio API） */

let audioCtx = null
let speakGeneration = 0

export function stopACVoice() {
  speakGeneration++
}

export async function ensureAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)()
  }
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume()
  }
  return audioCtx
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 母音っぽい高さのばらつき */
function vowelMultiplier(char) {
  if (/[あかさたなはまやらわがざだばぱぁアカサタナハマヤラワガザダバパａｋ]/.test(char)) return 1.0
  if (/[いきしちにひみりぎじぃびぴぃイキシチニヒミリギジビピｉ]/.test(char)) return 1.14
  if (/[うくすつぬふむゆるぐずづぶぷぅウクスツヌフムユルグズヅブプｕ]/.test(char)) return 0.94
  if (/[えけせてねへめれげぜでべぺぇエケセテネヘメレゲゼデベペｅ]/.test(char)) return 1.06
  if (/[おこそとのほもよろごぞどぼぽぉオコソトノホモヨロゴゾドボポｏ]/.test(char)) return 0.88
  if (/[んンn]/.test(char)) return 0.82
  return 1.02
}

function* iterSpeechUnits(text) {
  for (const char of text) {
    if (/\s/.test(char)) continue
    if (/[、，,]/.test(char)) {
      yield { type: 'pause', ms: 130 }
      continue
    }
    if (/[。.!?！？]/.test(char)) {
      yield { type: 'pause', ms: 260 }
      continue
    }
    if (/[…‥]/.test(char)) {
      yield { type: 'pause', ms: 200 }
      continue
    }
    if (/[「」『』（）()【】\[\]""'']/.test(char)) {
      yield { type: 'pause', ms: 50 }
      continue
    }
    yield { type: 'blip', char }
  }
}

function playBlip(ctx, hz, volume = 0.22) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.value = hz
  const t = ctx.currentTime
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.058)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(t)
  osc.stop(t + 0.065)
}

/**
 * @param {string} text
 * @param {{ pitch?: number, speed?: number, volume?: number }} [options]
 * pitch: 0〜1（低い=兄貴っぽい）
 */
export async function speakAC(text, options = {}) {
  const trimmed = text?.trim()
  if (!trimmed) return

  const gen = ++speakGeneration
  const ctx = await ensureAudioContext()
  const { pitch = 0.32, speed = 1.05, volume = 0.22 } = options
  const baseHz = 95 + pitch * 155
  const interval = 66 / speed

  for (const unit of iterSpeechUnits(trimmed)) {
    if (gen !== speakGeneration) return
    if (unit.type === 'pause') {
      await sleep(unit.ms)
      continue
    }
    const hz = baseHz * vowelMultiplier(unit.char) * (0.9 + Math.random() * 0.2)
    playBlip(ctx, hz, volume)
    await sleep(interval)
  }
}
