/** アニキ用マンブルスピーチ（Mumble Speech / Web Audio API） */

import { ensureAudioContext } from './ac-voice.js'

let mumbleGeneration = 0
/** 1セリフ内でピッチを固定して「同じ人が喋ってる」感を出す */
let sessionBaseHz = null

export function stopMumbleVoice() {
  mumbleGeneration++
  sessionBaseHz = null
}

/** 新しいセリフ開始時に呼ぶ（ピッチをそのセリフ内で固定） */
export function startMumbleLine() {
  sessionBaseHz = null
}

function getSessionBaseHz() {
  if (sessionBaseHz === null) {
    sessionBaseHz = 108 + Math.random() * 20
  }
  return sessionBaseHz
}

/** 母音ごとのピッチ倍率 + フォルマント（男性声の近似） */
function vowelProfile(char) {
  if (/[いきしちにひみりぎじぃびぴぃイキシチニヒミリギジビピｉ]/.test(char)) {
    return { pitch: 1.1, f1: 320, f2: 2100 }
  }
  if (/[うくすつぬふむゆるぐずづぶぷぅウクスツヌフムユルグズヅブプｕ]/.test(char)) {
    return { pitch: 0.92, f1: 280, f2: 900 }
  }
  if (/[えけせてねへめれげぜでべぺぇエケセテネヘメレゲゼデベペｅ]/.test(char)) {
    return { pitch: 1.04, f1: 420, f2: 2000 }
  }
  if (/[おこそとのほもよろごぞどぼぽぉオコソトノホモヨロゴゾドボポｏ]/.test(char)) {
    return { pitch: 0.88, f1: 460, f2: 820 }
  }
  if (/[んンn]/.test(char)) return { pitch: 0.78, f1: 240, f2: 700 }
  // あ行・その他 → 「あ」寄り
  return { pitch: 1.0, f1: 620, f2: 1180 }
}

function shouldPlayMumble(char) {
  if (!char || /\s/.test(char)) return false
  if (/[、，,。.!?！？…‥「」『』（）()【】\[\]""'']/.test(char)) return false
  return true
}

function playMumbleBlip(ctx, char, volume = 0.22) {
  const { pitch, f1, f2 } = vowelProfile(char)
  const hz = getSessionBaseHz() * pitch * (0.97 + Math.random() * 0.06)
  const duration = 0.048 + Math.random() * 0.018
  const t = ctx.currentTime

  // 声帯の基本周波数（三角波 = 柔らかいソース）
  const source = ctx.createOscillator()
  source.type = 'triangle'
  source.frequency.setValueAtTime(hz * 1.18, t)
  source.frequency.exponentialRampToValueAtTime(hz, t + duration * 0.38)

  // 高域を切ってノイズ感を抑える
  const lpf = ctx.createBiquadFilter()
  lpf.type = 'lowpass'
  lpf.frequency.value = Math.min(600, hz * 3.5)
  lpf.Q.value = 0.5

  // フォルマント1（母音の「口の形」）
  const formant1 = ctx.createBiquadFilter()
  formant1.type = 'bandpass'
  formant1.frequency.value = f1
  formant1.Q.value = 7

  // フォルマント2（明るさ）
  const formant2 = ctx.createBiquadFilter()
  formant2.type = 'bandpass'
  formant2.frequency.value = f2
  formant2.Q.value = 4

  const bodyGain = ctx.createGain()
  bodyGain.gain.value = 0.88
  const brightGain = ctx.createGain()
  brightGain.gain.value = 0.12

  const master = ctx.createGain()
  master.gain.setValueAtTime(0.0001, t)
  master.gain.linearRampToValueAtTime(volume, t + 0.007)
  master.gain.exponentialRampToValueAtTime(0.0001, t + duration)

  source.connect(lpf)
  lpf.connect(formant1)
  lpf.connect(formant2)
  formant1.connect(bodyGain)
  formant2.connect(brightGain)
  bodyGain.connect(master)
  brightGain.connect(master)
  master.connect(ctx.destination)

  source.start(t)
  source.stop(t + duration + 0.01)
}

/** タイプライター1文字ごとに呼ぶ */
export function playMumbleForChar(char) {
  if (!shouldPlayMumble(char)) return
  const gen = mumbleGeneration
  ensureAudioContext()
    .then((ctx) => {
      if (gen !== mumbleGeneration) return
      playMumbleBlip(ctx, char)
    })
    .catch(() => {})
}
