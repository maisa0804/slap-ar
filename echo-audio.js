import { ensureAudioContext } from './ac-voice.js'

const bufferCache = new Map()

async function loadBuffer(ctx, url) {
  if (bufferCache.has(url)) return bufferCache.get(url)
  const res = await fetch(url)
  const arrayBuffer = await res.arrayBuffer()
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer)
  bufferCache.set(url, audioBuffer)
  return audioBuffer
}

/** ディレイ＋フィードバックでエコー付き再生 */
export async function playWithEcho(url) {
  const ctx = await ensureAudioContext()
  const buffer = await loadBuffer(ctx, url)

  const source = ctx.createBufferSource()
  source.buffer = buffer

  const dry = ctx.createGain()
  dry.gain.value = 0.72

  const delay1 = ctx.createDelay(2.0)
  delay1.delayTime.value = 0.22
  const fb1 = ctx.createGain()
  fb1.gain.value = 0.4
  const wet1 = ctx.createGain()
  wet1.gain.value = 0.42

  const delay2 = ctx.createDelay(2.0)
  delay2.delayTime.value = 0.48
  const wet2 = ctx.createGain()
  wet2.gain.value = 0.24

  source.connect(dry)
  dry.connect(ctx.destination)

  source.connect(delay1)
  delay1.connect(fb1)
  fb1.connect(delay1)
  delay1.connect(wet1)
  wet1.connect(ctx.destination)

  source.connect(delay2)
  delay2.connect(wet2)
  wet2.connect(ctx.destination)

  source.start(0)
}
