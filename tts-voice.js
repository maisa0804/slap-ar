/** OpenAI TTS: キャッシュ mp3 優先 → 未登録は /api/tts（音声は英語） */

import { TEXT_TO_SOUND } from './voice-lines.ts'

let speakGeneration = 0
let currentAudio = null
let currentObjectUrl = null
let abortController = null

function revokeCurrentUrl() {
  if (currentObjectUrl) {
    URL.revokeObjectURL(currentObjectUrl)
    currentObjectUrl = null
  }
}

function cleanupPlayback() {
  abortController?.abort()
  abortController = null
  if (currentAudio) {
    currentAudio.pause()
    currentAudio.removeAttribute('src')
    currentAudio.load()
    currentAudio = null
  }
  revokeCurrentUrl()
}

export function stopTTSVoice() {
  speakGeneration++
  cleanupPlayback()
}

function playAudioElement(audio, gen) {
  currentAudio = audio
  return new Promise((resolve, reject) => {
    const onEnd = () => {
      audio.removeEventListener('ended', onEnd)
      audio.removeEventListener('error', onErr)
      if (gen === speakGeneration) cleanupPlayback()
      resolve()
    }
    const onErr = () => {
      audio.removeEventListener('ended', onEnd)
      audio.removeEventListener('error', onErr)
      reject(new Error('voice playback failed'))
    }
    audio.addEventListener('ended', onEnd)
    audio.addEventListener('error', onErr)
    audio.play().catch(reject)
  })
}

function waitForCanPlay(audio) {
  if (audio.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const onReady = () => { cleanup(); resolve() }
    const onErr = () => { cleanup(); reject(new Error('audio preload failed')) }
    const cleanup = () => {
      audio.removeEventListener('canplaythrough', onReady)
      audio.removeEventListener('error', onErr)
    }
    audio.addEventListener('canplaythrough', onReady, { once: true })
    audio.addEventListener('error', onErr, { once: true })
    audio.preload = 'auto'
    audio.load()
  })
}

async function fetchTTSBlob(text, signal) {
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal,
  })

  if (!res.ok) {
    const errBody = await res.text().catch(() => '')
    throw new Error(`TTS ${res.status}${errBody ? `: ${errBody}` : ''}`)
  }

  return res.blob()
}

/**
 * 音声を先読みして、再生開始までの待ちをなくす
 * @param {string} text
 * @returns {Promise<{ audio: HTMLAudioElement, objectUrl?: string } | null>}
 */
export async function prepareTTS(text) {
  const trimmed = text?.trim()
  if (!trimmed) return null

  const cached = TEXT_TO_SOUND[trimmed]
  if (cached) {
    const audio = new Audio(cached)
    await waitForCanPlay(audio)
    return { audio }
  }

  abortController = new AbortController()
  const blob = await fetchTTSBlob(trimmed, abortController.signal)
  abortController = null

  const objectUrl = URL.createObjectURL(blob)
  const audio = new Audio(objectUrl)
  await waitForCanPlay(audio)
  return { audio, objectUrl }
}

/**
 * prepareTTS で用意した音声を即再生
 * @param {{ audio: HTMLAudioElement, objectUrl?: string }} prepared
 * @param {number} gen
 */
export async function playPrepared(prepared, gen) {
  if (!prepared?.audio || gen !== speakGeneration) return

  cleanupPlayback()
  currentAudio = prepared.audio
  if (prepared.objectUrl) {
    revokeCurrentUrl()
    currentObjectUrl = prepared.objectUrl
  }
  await playAudioElement(prepared.audio, gen)
}

/** stop 後に prepare 済み音声を即再生 */
export async function speakPreparedVoice(prepared) {
  if (!prepared?.audio) return
  stopTTSVoice()
  await playPrepared(prepared, speakGeneration)
}

async function playCached(src, gen) {
  const audio = new Audio(src)
  await waitForCanPlay(audio)
  await playAudioElement(audio, gen)
}

async function playFromApi(text, gen) {
  abortController = new AbortController()
  const blob = await fetchTTSBlob(text, abortController.signal)

  if (gen !== speakGeneration) return

  revokeCurrentUrl()
  currentObjectUrl = URL.createObjectURL(blob)
  const audio = new Audio(currentObjectUrl)
  await playAudioElement(audio, gen)
}

/**
 * 固定セリフは public/sounds/*.mp3、AIチャット等は API 合成
 * @param {string} text
 * @returns {Promise<void>}
 */
export async function speakVoice(text) {
  const trimmed = text?.trim()
  if (!trimmed) return

  stopTTSVoice()
  const gen = speakGeneration

  const cached = TEXT_TO_SOUND[trimmed]
  if (cached) {
    try {
      await playCached(cached, gen)
      return
    } catch (err) {
      console.warn('cached voice failed, try API:', err)
      if (gen !== speakGeneration) return
    }
  }

  await playFromApi(trimmed, gen)
}
