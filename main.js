import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { HandLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import { drawSlapEffect, updateKatsuMeter, updateScreenFilter, resetScreenFilter } from './effects.js'
import {
  initSweatParticles,
  spawnSweat,
  updateSweatParticles,
  clearSweatParticles,
} from './sweat-particles.js'
import { ensureAudioContext, stopACVoice } from './ac-voice.js'
import { playMumbleForChar, stopMumbleVoice, startMumbleLine } from './mumble-voice.js'
import { playWithEcho } from './echo-audio.js'
import { stopTTSVoice } from './tts-voice.js'
import {
  VOICES_SLAP_EN,
  VOICE_HALFWAY_EN,
  VOICE_FINISH_EN,
} from './voice-lines.ts'

const keyword = localStorage.getItem('slap-ar-keyword') ?? null

// ===== Three.js セットアップ =====
const renderer = new THREE.WebGLRenderer({
  canvas: document.getElementById('ar-canvas'),
  alpha: true,
  antialias: true,
})
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setPixelRatio(window.devicePixelRatio)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.35

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100)

// フォグ：召喚前は濃い、召喚アニメで消える
const FOG_DENSE = 0.38
const FOG_CLEAR = 0.0
scene.fog = new THREE.FogExp2(0x06040c, FOG_DENSE)

const CHAT_CAMERA        = { x: 0, y: 1.05, z: 1.1, lookY: 1.28, fov: 46 }
const CHAT_CAMERA_SALUTE = { x: 0, y: 1.5,  z: 1.1, lookY: 1.55, fov: 46 }
const AR_CAMERA          = { x: 0, y: 1.2,  z: 0.85, lookY: 1.35, fov: 28 }
const HIT_CAMERA         = { x: 0, y: 1.25, z: 0.25, lookY: 1.4,  fov: 12 }
const CLOSEUP_CAMERA     = { x: 0, y: 1.48, z: 0.52, lookY: 1.55, fov: 20 }

const AR_TRANSITION_FALLBACK = 'そのモヤモヤ、全部俺にぶつけろ！！'

let transitionCameraActive = false
let transitionCameraFrom = null
let transitionCameraTo = null
let transitionCameraStart = 0
let transitionCameraDuration = 1.1

let chatLookY = CHAT_CAMERA_SALUTE.lookY
let isSaluting = false

function applyCamera({ x, y, z, lookY, fov }) {
  camera.position.set(x, y, z)
  camera.fov = fov
  camera.lookAt(0, lookY, 0)
  camera.updateProjectionMatrix()
  chatLookY = lookY
}

applyCamera(CHAT_CAMERA)

const hemiLight = new THREE.HemisphereLight(0xfff2ea, 0x3a2818, 0.95)
scene.add(hemiLight)

const keyLight = new THREE.DirectionalLight(0xffffff, 1.45)
keyLight.position.set(1.2, 2.8, 2.6)
scene.add(keyLight)

const fillLight = new THREE.DirectionalLight(0xffeedd, 0.85)
fillLight.position.set(-1.4, 1.4, 2.2)
scene.add(fillLight)

const frontFill = new THREE.PointLight(0xfff8f0, 1.35, 10)
frontFill.position.set(0, 1.15, 2.1)
scene.add(frontFill)

const rimLight = new THREE.DirectionalLight(0xffaa66, 0.55)
rimLight.position.set(0, 1.6, -2.8)
scene.add(rimLight)

function setCharacterLighting(phase) {
  if (phase === 'ar') {
    hemiLight.intensity = 1.15
    keyLight.intensity = 1.75
    fillLight.intensity = 1.05
    frontFill.intensity = 2.0
    rimLight.intensity = 0.7
    renderer.toneMappingExposure = 1.45
    return
  }
  hemiLight.intensity = 0.95
  keyLight.intensity = 1.45
  fillLight.intensity = 0.85
  frontFill.intensity = 1.35
  rimLight.intensity = 0.55
  renderer.toneMappingExposure = 1.35
}

setCharacterLighting('chat')

// ===== Chat stage（兄貴シーンの背景演出） =====
const chatStage = new THREE.Group()
const stageBgCanvas = document.createElement('canvas')
stageBgCanvas.width = 512
stageBgCanvas.height = 512
const stageBgCtx = stageBgCanvas.getContext('2d')
const stageBgTexture = new THREE.CanvasTexture(stageBgCanvas)
scene.background = stageBgTexture

const chatSpot = new THREE.SpotLight(0xffaa66, 4.2, 16, 0.45, 0.3, 1)
chatSpot.position.set(0.4, 3.8, 2.8)
chatSpot.target.position.set(0, 1.05, 0)
scene.add(chatSpot.target)
scene.add(chatSpot)

const chatRim = new THREE.DirectionalLight(0x8866ff, 0.5)
chatRim.position.set(-1.5, 2.5, -3)
scene.add(chatRim)

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(2.8, 64),
  new THREE.MeshStandardMaterial({
    color: 0x141018,
    metalness: 0.55,
    roughness: 0.45,
    emissive: 0x331100,
    emissiveIntensity: 0.25,
  }),
)
floor.rotation.x = -Math.PI / 2
floor.position.y = 0.001
chatStage.add(floor)

const floorRing = new THREE.Mesh(
  new THREE.RingGeometry(1.6, 2.05, 64),
  new THREE.MeshBasicMaterial({
    color: 0xff4400,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
  }),
)
floorRing.rotation.x = -Math.PI / 2
floorRing.position.y = 0.01
chatStage.add(floorRing)

const innerRing = new THREE.Mesh(
  new THREE.RingGeometry(0.95, 1.05, 48),
  new THREE.MeshBasicMaterial({
    color: 0xff6622,
    transparent: true,
    opacity: 0.2,
    side: THREE.DoubleSide,
  }),
)
innerRing.rotation.x = -Math.PI / 2
innerRing.position.y = 0.012
chatStage.add(innerRing)

scene.add(chatStage)
initSweatParticles(scene)

function paintStageBackground(pulse) {
  const w = stageBgCanvas.width
  const h = stageBgCanvas.height
  stageBgCtx.fillStyle = '#06040c'
  stageBgCtx.fillRect(0, 0, w, h)

  const sky = stageBgCtx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#1a0e2e')
  sky.addColorStop(0.45, '#120a1c')
  sky.addColorStop(1, '#050308')
  stageBgCtx.fillStyle = sky
  stageBgCtx.fillRect(0, 0, w, h)

  const glow = stageBgCtx.createRadialGradient(256, 330, 10, 256, 310, 210 + pulse * 40)
  glow.addColorStop(0, `rgba(255, 95, 25, ${0.5 + pulse * 0.2})`)
  glow.addColorStop(0.3, `rgba(180, 45, 10, ${0.22 + pulse * 0.08})`)
  glow.addColorStop(0.65, 'rgba(40, 10, 30, 0.12)')
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)')
  stageBgCtx.fillStyle = glow
  stageBgCtx.fillRect(0, 0, w, h)

  const topGlow = stageBgCtx.createRadialGradient(256, 80, 0, 256, 80, 180)
  topGlow.addColorStop(0, 'rgba(100, 60, 180, 0.18)')
  topGlow.addColorStop(1, 'rgba(0, 0, 0, 0)')
  stageBgCtx.fillStyle = topGlow
  stageBgCtx.fillRect(0, 0, w, h)

  stageBgTexture.needsUpdate = true
}

function updateChatStage(t, speaking) {
  const pulse = speaking
    ? Math.sin(t * 10) * 0.35 + 0.55
    : Math.sin(t * 0.7) * 0.12 + 0.18
  paintStageBackground(pulse)

  chatSpot.intensity = 3.8 + pulse * 2.2
  floorRing.material.opacity = 0.28 + pulse * 0.18
  innerRing.rotation.z = t * 0.15

}

function setChatStageVisible(visible) {
  chatStage.visible = visible
  chatSpot.visible = visible
  chatRim.visible = visible
  scene.background = visible ? stageBgTexture : null
}

paintStageBackground(0)

// プレースホルダー（モデル未配置時）
const placeholderGeo = new THREE.BoxGeometry(0.8, 1.4, 0.4)
const placeholderMat = new THREE.MeshStandardMaterial({ color: 0xff4400 })
const placeholder = new THREE.Mesh(placeholderGeo, placeholderMat)
placeholder.position.set(0, 0, 0)
scene.add(placeholder)

// GLTFモデル読み込み
const loader = new GLTFLoader()
const clock = new THREE.Clock()
let anikiModel = null
let anikiBaseY = 0
let mixer = null
let idleAction = null
let runAction = null
let hitAction = null
let headBone = null
const pumpBones = []
const actionMap = {}   // clip名 → AnimationAction

// 召喚アニメ状態
const SUMMON_Z_START   = -7
const SUMMON_Z_END     = 0
const SUMMON_RUN_LOOPS = 1    // run クリップを1回だけ再生
let summonProgress = null     // null=待機中, 0〜1=アニメ中, 完了後はnull
let summonStartTime = 0
let summonDuration = 4.0      // startSummonAnimation() で run クリップ長から再計算
let shakeAmplitude = 0        // カメラシェイク強度（Tween中に変化）


function fitAnikiModel(model) {
  const box = new THREE.Box3().setFromObject(model)
  const size = box.getSize(new THREE.Vector3())
  const scale = 1.8 / size.y
  model.scale.setScalar(scale)

  box.setFromObject(model)
  const center = box.getCenter(new THREE.Vector3())
  model.position.set(-center.x, -box.min.y, SUMMON_Z_START)
  anikiBaseY = model.position.y
}

function setupAnikiAnimations(gltf) {
  if (!gltf.animations.length) return

  mixer = new THREE.AnimationMixer(anikiModel)

  // 全クリップをアクションマップに登録
  gltf.animations.forEach((clip) => {
    actionMap[clip.name] = mixer.clipAction(clip)
  })


  const idleClip =
    gltf.animations.find((clip) => clip.name === 'fighting_idle') ??
    gltf.animations.find((clip) => clip.name === 'idle') ??
    gltf.animations[0]
  idleAction = actionMap[idleClip.name]
  idleAction.setLoop(THREE.LoopRepeat, Infinity)

  runAction = actionMap['run'] ?? null

  // ヒット系クリップを一括でLoopOnce設定
  const HIT_CLIPS = ['head_hit', 'right_head_hit', 'stomach_hit']
  HIT_CLIPS.forEach((name) => {
    if (actionMap[name]) {
      actionMap[name].setLoop(THREE.LoopOnce, 1)
      actionMap[name].clampWhenFinished = false
    }
  })
  hitAction = actionMap['head_hit'] ?? null

  // saluteはLoopOnceでクランプ
  if (actionMap['salute']) {
    actionMap['salute'].setLoop(THREE.LoopOnce, 1)
    actionMap['salute'].clampWhenFinished = true
  }

  // 召喚前のショーケース開始（idleから）
  idleAction.play()
  startIdleShowcase()
}

let hitFinishedHandler = null

function playHitAnimation(direction = 'left', progress = 0) {
  if (!mixer || !idleAction) return false

  // 前のfinishedリスナーを必ず外してから登録（連打による積み重ね防止）
  if (hitFinishedHandler) {
    mixer.removeEventListener('finished', hitFinishedHandler)
    hitFinishedHandler = null
  }

  const clipName =
    progress >= 0.6 && actionMap['stomach_hit']
      ? 'stomach_hit'
      : direction === 'right' && actionMap['right_head_hit']
        ? 'right_head_hit'
        : 'head_hit'

  const chosenAction = actionMap[clipName]
  if (!chosenAction) return false

  chosenAction.reset()
  chosenAction.setEffectiveTimeScale(1)
  chosenAction.setEffectiveWeight(1)
  chosenAction.play()
  idleAction.crossFadeTo(chosenAction, 0.05, false)

  hitFinishedHandler = (e) => {
    if (e.action !== chosenAction) return
    mixer.removeEventListener('finished', hitFinishedHandler)
    hitFinishedHandler = null
    chosenAction.fadeOut(0.15)
    idleAction.reset().fadeIn(0.2).play()
  }
  mixer.addEventListener('finished', hitFinishedHandler)
  return true
}

function hideLoadingScreen() {
  const el = document.getElementById('loading-screen')
  if (!el) return
  el.classList.add('fade-out')
  el.addEventListener('transitionend', () => el.classList.add('hidden'), { once: true })
}

loader.load(
  '/models/aniki.glb',
  (gltf) => {
    anikiModel = gltf.scene

    anikiModel.traverse((child) => {
      if (child.isBone && /Head$/i.test(child.name) && !/HeadTop/i.test(child.name)) {
        headBone = child
      }
      if (child.isBone && /Arm|ForeArm|Spine2/i.test(child.name)) {
        pumpBones.push({ bone: child, baseScale: child.scale.clone() })
      }
      if (child.isMesh) {
        child.castShadow = true
        const mats = Array.isArray(child.material) ? child.material : [child.material]
        mats.forEach((mat) => {
          if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
            mat.roughness = Math.min(mat.roughness ?? 0.5, 0.62)
            mat.metalness = Math.min(mat.metalness ?? 0, 0.12)
          }
        })
      }
    })

    fitAnikiModel(anikiModel)
    setupAnikiAnimations(gltf)
    scene.add(anikiModel)
    scene.remove(placeholder)
    hideLoadingScreen()
  },
  undefined,
  (err) => {
    console.warn('aniki.glb load failed:', err)
    hideLoadingScreen()
  }
)

// ===== アニメーションループ =====
let currentPhase = 'summon'   // summon → chat → ar → clear
let isSpeaking = false

// ヒット時ズーム（0=通常AR, 1=ドアップ）
let hitZoomT = 0
const HIT_ZOOM_IN_SPEED  = 18  // ズームインの速さ（大きいほど速い）
const HIT_ZOOM_OUT_SPEED = 0.9 // ズームアウトの速さ
let hitZoomActive = false
let hitShakeT = 0  // ヒットシェイク残り時間（秒）

function triggerHitZoom() {
  hitZoomT = 1.0
  hitZoomActive = true
  hitShakeT = 0.35  // シェイク持続時間（秒）
}

function lerpCameraHit(t) {
  const a = AR_CAMERA
  const b = HIT_CAMERA
  camera.position.x = a.x + (b.x - a.x) * t
  camera.position.y = a.y + (b.y - a.y) * t
  camera.position.z = a.z + (b.z - a.z) * t
  camera.fov        = a.fov + (b.fov - a.fov) * t
  camera.lookAt(0, a.lookY + (b.lookY - a.lookY) * t, 0)
  camera.updateProjectionMatrix()
}

function startCameraTransition(to, duration = 1.1) {
  transitionCameraFrom = {
    x: camera.position.x,
    y: camera.position.y,
    z: camera.position.z,
    lookY: chatLookY,
    fov: camera.fov,
  }
  transitionCameraTo = to
  transitionCameraStart = performance.now()
  transitionCameraDuration = duration
  transitionCameraActive = true
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function updateTransitionCamera() {
  if (!transitionCameraActive || !transitionCameraFrom || !transitionCameraTo) return

  const raw = Math.min(
    (performance.now() - transitionCameraStart) / (transitionCameraDuration * 1000),
    1,
  )
  const ease = easeInOutCubic(raw)
  const a = transitionCameraFrom
  const b = transitionCameraTo

  camera.position.x = a.x + (b.x - a.x) * ease
  camera.position.y = a.y + (b.y - a.y) * ease
  camera.position.z = a.z + (b.z - a.z) * ease
  camera.fov = a.fov + (b.fov - a.fov) * ease
  chatLookY = a.lookY + (b.lookY - a.lookY) * ease
  camera.lookAt(0, chatLookY, 0)
  camera.updateProjectionMatrix()

  if (raw >= 1) transitionCameraActive = false
}

function animate() {
  requestAnimationFrame(animate)
  const delta = clock.getDelta()
  const t = performance.now() * 0.001
  mixer?.update(delta)

  const target = anikiModel ?? placeholder

  // 召喚Tweenの更新
  if (summonProgress !== null) {
    const elapsed = t - summonStartTime
    const raw = Math.min(elapsed / summonDuration, 1)

    // リニア移動（runアニメと速度を合わせる）
    summonProgress = raw

    if (anikiModel) {
      anikiModel.position.z = SUMMON_Z_START + (SUMMON_Z_END - SUMMON_Z_START) * raw
    }
    if (scene.fog) {
      scene.fog.density = FOG_DENSE * (1 - raw)
    }
    shakeAmplitude = Math.sin(raw * Math.PI) * 0.025

    if (raw >= 1) {
      summonProgress = null
      shakeAmplitude = 0
      if (scene.fog) scene.fog.density = FOG_CLEAR
      onSummonArrived()
    }
  }


  if (currentPhase === 'summon') {
    renderer.setClearColor(0x06040c, 1)
    updateChatStage(t, false)

    // カメラシェイク適用
    if (shakeAmplitude > 0) {
      const freq = 28
      camera.position.x = CHAT_CAMERA.x + Math.sin(t * freq * 1.3) * shakeAmplitude
      camera.position.y = CHAT_CAMERA.y + Math.sin(t * freq) * shakeAmplitude * 0.6
    }
  } else if (currentPhase === 'chat') {
    renderer.setClearColor(0x06040c, 1)
    updateChatStage(t, isSpeaking)

    // salute → idle でカメラがなめらかに下がる（サリュート中はキープ）
    if (!isSaluting && !transitionCameraActive) {
      const camSpeed = delta * 0.8
      camera.position.x += (CHAT_CAMERA.x     - camera.position.x) * camSpeed
      camera.position.y += (CHAT_CAMERA.y     - camera.position.y) * camSpeed
      camera.position.z += (CHAT_CAMERA.z     - camera.position.z) * camSpeed
      chatLookY          += (CHAT_CAMERA.lookY - chatLookY)         * camSpeed
      camera.lookAt(0, chatLookY, 0)
    }

    if (!mixer) target.rotation.y = Math.sin(t * 0.4) * 0.2
    const baseY = anikiModel ? anikiBaseY : 0
    if (isSpeaking) {
      target.position.y = baseY + Math.sin(t * 12) * 0.04
      if (!mixer) target.scale.setScalar(1 + Math.sin(t * 10) * 0.03)
    } else {
      target.position.y = baseY
      if (!mixer) target.scale.setScalar(1)
    }
  } else if (currentPhase === 'transition') {
    renderer.setClearColor(0x06040c, 1)
    updateChatStage(t, false)
    updateTransitionCamera()
  } else if (currentPhase === 'ar') {
    renderer.setClearColor(0x06040c, 1)
    updateChatStage(t, false)
    if (target.parent && !mixer) target.rotation.y += 0.005

    // ヒットズームカメラ（ズームアウトのみ毎フレーム）
    if (hitZoomActive) {
      hitZoomT = Math.max(0, hitZoomT - delta * HIT_ZOOM_OUT_SPEED)
      lerpCameraHit(hitZoomT)
      if (hitZoomT <= 0) hitZoomActive = false
    }

    // ヒットシェイク
    if (hitShakeT > 0) {
      hitShakeT = Math.max(0, hitShakeT - delta)
      const shakeStrength = (hitShakeT / 0.35) * 0.018
      const freq = 55
      camera.position.x += Math.sin(t * freq * 1.7) * shakeStrength
      camera.position.y += Math.sin(t * freq * 1.2) * shakeStrength * 0.6
    }

    if (hitCount > 0) updateScreenFilter(hitCount / MAX_HITS)
    detectSlap()
    updateSweatParticles(delta)
  }

  if (currentPhase !== 'clear') renderer.render(scene, camera)
}
animate()

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  if (handCtx) {
    handCanvas.width  = window.innerWidth
    handCanvas.height = window.innerHeight
  }
})

// ===== 召喚前ショーケース（ボタン待機中のポーズローテーション） =====
const SHOWCASE_CLIPS = ['punch_combo', 'punching', 'side_step']
const SHOWCASE_DURATION_MIN = 2800  // ms
const SHOWCASE_DURATION_MAX = 4200  // ms
let showcaseTimer = null
let showcaseActions = []
let showcaseIndex = -1

function startIdleShowcase() {
  // actionMap はこの時点では確定している（setupAnikiAnimations内から呼ばれる）
  showcaseActions = SHOWCASE_CLIPS
    .map(name => actionMap[name] ?? null)
    .filter(Boolean)

  scheduleNextShowcase()
}

function scheduleNextShowcase() {
  const delay = SHOWCASE_DURATION_MIN + Math.random() * (SHOWCASE_DURATION_MAX - SHOWCASE_DURATION_MIN)
  showcaseTimer = setTimeout(playNextShowcase, delay)
}

function playNextShowcase() {
  if (!mixer || currentPhase !== 'summon') return

  // ランダムで次を選ぶ（直前と被らないように）
  let next
  do {
    next = Math.floor(Math.random() * showcaseActions.length)
  } while (showcaseActions.length > 1 && next === showcaseIndex)
  showcaseIndex = next

  const nextAction = showcaseActions[next]
  if (!nextAction) { scheduleNextShowcase(); return }

  // 現在再生中のショーケース系アクションをフェードアウト
  showcaseActions.forEach(a => {
    if (a !== nextAction && a.isRunning()) a.fadeOut(0.55)
  })
  nextAction.reset().fadeIn(0.55).play()

  scheduleNextShowcase()
}

function stopIdleShowcase() {
  if (showcaseTimer) {
    clearTimeout(showcaseTimer)
    showcaseTimer = null
  }
}

// ===== 地響きSE（Web Audio） =====
function playRumbleSE() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)()
    const totalDur = summonDuration + 0.3

    // ローパス通したノイズバースト（地鳴り感）
    const bufSize = ac.sampleRate * totalDur
    const buf = ac.createBuffer(1, bufSize, ac.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1)

    const src = ac.createBufferSource()
    src.buffer = buf

    const filter = ac.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 80
    filter.Q.value = 2.5

    const gain = ac.createGain()
    // フェードイン → ピーク → フェードアウト
    gain.gain.setValueAtTime(0, ac.currentTime)
    gain.gain.linearRampToValueAtTime(0.55, ac.currentTime + 0.4)
    gain.gain.linearRampToValueAtTime(0.42, ac.currentTime + summonDuration * 0.7)
    gain.gain.linearRampToValueAtTime(0, ac.currentTime + totalDur)

    src.connect(filter)
    filter.connect(gain)
    gain.connect(ac.destination)
    src.start()

    // 足音的なパルス（ズン×4）
    const stepCount = 6
    for (let s = 0; s < stepCount; s++) {
      const when = ac.currentTime + 0.15 + s * (summonDuration / stepCount) * 0.82
      const osc = ac.createOscillator()
      const gStep = ac.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(55 + (stepCount - s) * 8, when)
      osc.frequency.linearRampToValueAtTime(28, when + 0.18)
      gStep.gain.setValueAtTime(0.5 + s * 0.06, when)
      gStep.gain.linearRampToValueAtTime(0, when + 0.22)
      osc.connect(gStep)
      gStep.connect(ac.destination)
      osc.start(when)
      osc.stop(when + 0.25)
    }
  } catch (e) {
    console.warn('RumbleSE:', e)
  }
}

// ===== 召喚フロー =====
function startSummonAnimation() {
  const overlay = document.getElementById('summon-overlay')
  overlay?.classList.add('hidden')

  stopIdleShowcase()

  // run を目標時間に合わせてスロー再生（2ループ分の時間を確保）
  const SUMMON_TARGET_SEC = 3.5
  summonDuration = SUMMON_TARGET_SEC
  if (runAction) {
    const clipDur = runAction.getClip().duration
    // 2ループ分をSUMMON_TARGET_SECに引き伸ばす → 自然なループになる
    runAction.setEffectiveTimeScale((clipDur * 2) / SUMMON_TARGET_SEC)
    runAction.setLoop(THREE.LoopRepeat, Infinity)
    showcaseActions.forEach(a => {
      if (a.isRunning()) a.fadeOut(0.25)
    })
    if (idleAction?.isRunning()) idleAction.fadeOut(0.25)
    runAction.reset().fadeIn(0.25).play()
  }

  playRumbleSE()
  summonStartTime = performance.now() * 0.001
  summonProgress = 0
}

function onSummonArrived() {
  if (anikiModel) {
    anikiModel.position.z = SUMMON_Z_END
  }

  if (mixer && runAction) {
    runAction.stop()
  }

  const saluteAction = actionMap['salute']
  if (mixer && saluteAction && idleAction) {
    // run → salute → idle の順で遷移
    isSaluting = true
    saluteAction.reset().fadeIn(0.3).play()

    const onSaluteDone = (e) => {
      if (e.action !== saluteAction) return
      mixer.removeEventListener('finished', onSaluteDone)
      isSaluting = false
      saluteAction.fadeOut(0.4)
      idleAction.reset().fadeIn(0.4).play()
    }
    mixer.addEventListener('finished', onSaluteDone)
  } else if (mixer && idleAction) {
    idleAction.reset().fadeIn(0.3).play()
  } else if (idleAction) {
    idleAction.reset().play()
  }

  currentPhase = 'chat'
  initChatPhase()
}

function initChatPhase() {
  applyCamera(CHAT_CAMERA_SALUTE)
  setVoiceStatus('')
  setVoiceUIEnabled(false)
  if (anikiSpeechText) anikiSpeechText.textContent = ''
  document.getElementById('chat-overlay')?.classList.remove('hidden-init')
  initSpeechRecognition()
  // キーワード表示して第一声（少し待ってから）
  setTimeout(() => sendChat(null), 600)
}

// ===== Web Speech API（読み上げ + 音声認識） =====
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
let recognition = null
let isListening = false
let speakSession = 0

function onSpeakEnd() {
  isSpeaking = false
  anikiSpeechWrap?.classList.remove('speaking')
}

function stopAllVoice() {
  speakSession++
  stopTTSVoice()
  stopACVoice()
  stopMumbleVoice()
  window.speechSynthesis.cancel()

  isSpeaking = false
  anikiSpeechWrap?.classList.remove('speaking')
}

async function speak(_text, _opts = {}) {
  // 音声出力なし
}

function setVoiceStatus(msg) {
  if (voiceStatus) voiceStatus.textContent = msg
}

function setVoiceUIEnabled(enabled) {
  if (voiceMic) voiceMic.disabled = !enabled
}

function initSpeechRecognition() {
  if (!SpeechRecognition) {
    setVoiceStatus('このブラウザは音声入力に未対応です（Chrome / Safari 推奨）')
    setVoiceUIEnabled(false)
    return
  }

  recognition = new SpeechRecognition()
  recognition.lang = 'ja-JP'
  recognition.interimResults = true
  recognition.continuous = false
  recognition.maxAlternatives = 1

  recognition.onstart = () => {
    isListening = true
    voiceMic?.classList.add('listening')
    setVoiceStatus('聞いてる…')
  }

  recognition.onresult = (e) => {
    let interim = ''
    let final = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript.trim()
      if (e.results[i].isFinal) final += t
      else interim += t
    }
    const preview = (final || interim).trim()
    if (preview) {
      userReply.textContent = preview
      userReply.classList.add('visible')
    }
    if (final.trim()) sendChat(final.trim())
  }

  let lastRecognitionError = null

  recognition.onerror = (e) => {
    console.error('[SpeechRecognition] error:', e.error)
    lastRecognitionError = e.error
    restoreBGMVolume()
    const messages = {
      'not-allowed': 'マイクの使用を許可してね',
      'no-speech': '声が聞こえなかった。もう一度',
      'network': 'ネットワークエラー。もう一度',
      'aborted': '',
    }
    const msg = messages[e.error] ?? '音声認識エラー。もう一度'
    if (msg) setVoiceStatus(msg)
    stopListening()
    if (!chatLocked) setVoiceUIEnabled(true)
  }

  recognition.onend = () => {
    isListening = false
    voiceMic?.classList.remove('listening')
    restoreBGMVolume()
    const err = lastRecognitionError
    lastRecognitionError = null
    if (chatLocked) return
    setVoiceUIEnabled(true)
    // エラーメッセージを上書きしない（not-allowed など重要なものを残す）
    if (!err || err === 'aborted' || err === 'no-speech') {
      setVoiceStatus('')
    }
  }
}

function stopListening() {
  if (!recognition || !isListening) return
  try { recognition.stop() } catch { /* already stopped */ }
  isListening = false
  voiceMic?.classList.remove('listening')
  restoreBGMVolume()
}

function startListening() {
  if (!recognition || chatLocked || isListening || isSpeaking) return
  stopTTSVoice()
  stopACVoice()
  window.speechSynthesis.cancel()
  isSpeaking = false
  duckBGM()
  setVoiceUIEnabled(false)
  setVoiceStatus('聞いてる…')
  try {
    recognition.start()
  } catch {
    // 連続 start 対策: 一度止めてから再開
    try {
      recognition.stop()
      setTimeout(() => {
        try { recognition.start() } catch {
          setVoiceStatus('マイクを押してもう一度')
          setVoiceUIEnabled(true)
        }
      }, 200)
    } catch {
      setVoiceStatus('マイクを押してもう一度')
      setVoiceUIEnabled(true)
    }
  }
}

// ===== Phase 1: チャット =====
const chatOverlay     = document.getElementById('chat-overlay')
const anikiSpeechWrap = document.getElementById('aniki-speech-wrap')
const anikiSpeechText = document.getElementById('aniki-speech-text')
const userReply       = document.getElementById('user-reply')
const voiceMic        = document.getElementById('voice-mic')
const voiceStatus     = document.getElementById('voice-status')

let chatMessages = []
let turnCount    = 0
const MAX_TURNS  = 5
let chatLocked   = false

function showAnikiTyping() {
  anikiSpeechText.innerHTML = '<span class="typing-dots"><span></span><span></span><span></span></span>'
  replayBubbleAnimation()
}

function showAnikiSpeech(text) {
  anikiSpeechText.textContent = text
  replayBubbleAnimation()
}

function replayBubbleAnimation() {
  anikiSpeechWrap.style.animation = 'none'
  anikiSpeechWrap.offsetHeight
  anikiSpeechWrap.style.animation = ''
}

function showUserReply(text) {
  userReply.textContent = text
  userReply.classList.add('visible')
}

function addBubble(text, role) {
  if (role === 'assistant') showAnikiSpeech(text)
  else showUserReply(text)
}

function finishChatTurn({ resumeMic = true } = {}) {
  chatLocked = false
  if (currentPhase !== 'chat') return
  setVoiceStatus('')
  setVoiceUIEnabled(true)
  if (resumeMic) {
    setTimeout(() => startListening(), 500)
  }
}

// ===== タイプライター =====
const TYPEWRITER_MS = 38  // 1文字あたりの表示間隔（ms）
let charQueue = []
let typewriterTimer = null
let xmlTagBuffer = ''

function pushChunkFiltered(chunk) {
  for (const ch of chunk) {
    if (xmlTagBuffer.length > 0) {
      xmlTagBuffer += ch
      if (ch === '>') {
        xmlTagBuffer = ''
      } else if (xmlTagBuffer.length > 24) {
        // タグじゃなかったのでバッファを吐き出す
        charQueue.push(...xmlTagBuffer)
        xmlTagBuffer = ''
      }
    } else if (ch === '<') {
      xmlTagBuffer = ch
    } else {
      charQueue.push(ch)
    }
  }
}

function startTypewriter() {
  if (typewriterTimer) return
  ensureAudioContext()
  startMumbleLine()
  isSpeaking = true
  anikiSpeechWrap?.classList.add('speaking')

  typewriterTimer = setInterval(() => {
    if (!charQueue.length) return
    const char = charQueue.shift()
    anikiSpeechText.textContent += char
    playMumbleForChar(char)
  }, TYPEWRITER_MS)
}

function stopTypewriter() {
  clearInterval(typewriterTimer)
  typewriterTimer = null
  charQueue = []
  isSpeaking = false
  anikiSpeechWrap?.classList.remove('speaking')

}

function waitTypewriterDone() {
  return new Promise((resolve) => {
    const check = () => {
      if (!charQueue.length) { resolve(); return }
      setTimeout(check, TYPEWRITER_MS * 2)
    }
    check()
  })
}

async function sendChat(userText) {
  if (chatLocked) return
  stopListening()
  chatLocked = true
  setVoiceUIEnabled(false)

  if (userText) {
    chatMessages.push({ role: 'user', content: userText })
    addBubble(userText, 'user')
  }

  setVoiceStatus('アニキが考えてる…')
  showAnikiTyping()

  try {
    const res = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: chatMessages,
        keyword,
        assistantTurn: turnCount + 1,
        maxTurns: MAX_TURNS,
      }),
    })

    if (!res.ok || !res.body) throw new Error('stream failed')

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let sseBuffer = ''
    let streamingStarted = false

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      sseBuffer += decoder.decode(value, { stream: true })
      const lines = sseBuffer.split('\n')
      sseBuffer = lines.pop() ?? ''

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        let event
        try { event = JSON.parse(line.slice(6)) } catch { continue }

        if (event.type === 'text') {
          if (!streamingStarted) {
            anikiSpeechText.textContent = ''
            xmlTagBuffer = ''
            streamingStarted = true
            replayBubbleAnimation()
            startTypewriter()
          }
          pushChunkFiltered(event.chunk)
        } else if (event.type === 'done') {
          const { reply, replyEn, finish } = event

          // タイプライターが打ち終わるまで待つ
          await waitTypewriterDone()
          stopTypewriter()
          anikiSpeechText.textContent = reply

          // 会話履歴はXML形式で保持（次ターンでサーバーがフォーマットを維持できるよう）
          chatMessages.push({ role: 'assistant', content: `<reply>${reply}</reply>\n<replyEn>${replyEn}</replyEn>\n<finish>${finish}</finish>` })
          turnCount++

          if (finish || turnCount > MAX_TURNS + 2) {
            await playToARTransition(reply)
            return
          }

          finishChatTurn({ resumeMic: true })
        } else if (event.type === 'error') {
          stopTypewriter()
          addBubble('（通信エラー。もう一度試して）', 'assistant')
          finishChatTurn({ resumeMic: false })
          setVoiceStatus('もう一度話しかけて')
        }
      }
    }
  } catch {
    stopTypewriter()
    addBubble('（通信エラー）', 'assistant')
    finishChatTurn({ resumeMic: false })
    setVoiceStatus('もう一度話しかけて')
  }
}

const BGM = new Audio('/sounds/ikoliks_aj-workout-gym-sport-music-381493.mp3')
BGM.loop = true
const BGM_NORMAL_VOLUME = 0.08
const BGM_DUCK_VOLUME = 0.015
BGM.volume = BGM_NORMAL_VOLUME
let bgmPlaying = false

function duckBGM() {
  BGM.volume = BGM_DUCK_VOLUME
}

function restoreBGMVolume() {
  BGM.volume = BGM_NORMAL_VOLUME
}

function startBGM() {
  if (bgmPlaying && !BGM.paused) return
  BGM.play()
    .then(() => { bgmPlaying = true })
    .catch(() => { bgmPlaying = false })
}

function stopBGM() {
  BGM.pause()
  BGM.currentTime = 0
  bgmPlaying = false
}

voiceMic?.addEventListener('click', async () => {
  await ensureAudioContext()
  startBGM()
  if (isListening) stopListening()
  else startListening()
})

// ===== 召喚ボタン初期化 =====

document.getElementById('summon-btn')?.addEventListener('click', async () => {
  await ensureAudioContext()
  startBGM()
  startSummonAnimation()
})

// ===== Phase 2: ARゲーム =====

async function getPreferredCamera() {
  // デバイス一覧取得のためにまず仮のストリームで権限を得る
  await navigator.mediaDevices.getUserMedia({ video: true }).then(s => s.getTracks().forEach(t => t.stop())).catch(() => {})
  const devices = await navigator.mediaDevices.enumerateDevices()
  const videoDevices = devices.filter(d => d.kind === 'videoinput')

  // 内蔵カメラ以外（外付けUSB等）を優先
  const external = videoDevices.find(d => !/facetime|built-in|内蔵|macbook/i.test(d.label))
  const deviceId = external ? external.deviceId : videoDevices[0]?.deviceId

  console.log('[Camera] 利用可能:', videoDevices.map(d => d.label))
  console.log('[Camera] 選択:', external ? external.label : videoDevices[0]?.label)

  return navigator.mediaDevices.getUserMedia({
    video: deviceId ? { deviceId: { exact: deviceId }, width: 1280, height: 720 } : { facingMode: 'user' },
  })
}

const video = document.getElementById('webcam')
let handLandmarker = null
let prevWristX     = null
let lastSlapTime   = 0
const SLAP_COOLDOWN = 400
let hitCount = 0
const MAX_HITS = 20

// ===== 手のランドマーク描画 =====
const handCanvas = document.getElementById('hand-canvas')
let handCtx = null

const JOINT_RADII = [
  9,                       // 0 手首
  4.5, 4, 3.5, 3,         // 1-4 親指
  6,   4, 3.5, 3,         // 5-8 人差し指
  6,   4, 3.5, 3,         // 9-12 中指
  5.5, 3.5, 3,   3,       // 13-16 薬指
  4.5, 3, 2.5,   2.5,     // 17-20 小指
]

const FINGER_CHAINS = [
  [0,1,2,3,4],
  [0,5,6,7,8],
  [0,9,10,11,12],
  [0,13,14,15,16],
  [0,17,18,19,20],
]
const PALM_INDICES = [0, 1, 5, 9, 13, 17]

let smoothed = []
const LERP = 0.42

function initHandCanvas() {
  handCanvas.width  = window.innerWidth
  handCanvas.height = window.innerHeight
  handCtx = handCanvas.getContext('2d')
  handCanvas.style.display = 'block'
  smoothed = []
}

function clearHandCanvas() {
  handCtx?.clearRect(0, 0, handCanvas.width, handCanvas.height)
}

function lerpLandmarks(prev, next) {
  return next.map((lm, i) => {
    const p = prev[i] ?? lm
    return {
      x: p.x + (lm.x - p.x) * LERP,
      y: p.y + (lm.y - p.y) * LERP,
      z: p.z + ((lm.z ?? 0) - (p.z ?? 0)) * LERP,
    }
  })
}

function drawCapsule(ctx, x1, y1, r1, x2, y2, r2) {
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.sqrt(dx * dx + dy * dy)
  if (len < 0.5) return
  const nx = -dy / len
  const ny =  dx / len
  const a1 = Math.atan2(ny, nx)
  const a2 = Math.atan2(-ny, -nx)
  ctx.beginPath()
  ctx.moveTo(x1 + nx * r1, y1 + ny * r1)
  ctx.lineTo(x2 + nx * r2, y2 + ny * r2)
  ctx.arc(x2, y2, r2, a1, a2)
  ctx.lineTo(x1 - nx * r1, y1 - ny * r1)
  ctx.arc(x1, y1, r1, a2, a1)
  ctx.closePath()
}

function drawHandLandmarks(allLandmarks) {
  if (!handCtx) return
  clearHandCanvas()
  if (!allLandmarks.length) { smoothed = []; return }

  const W = handCanvas.width
  const H = handCanvas.height

  if (smoothed.length !== allLandmarks.length) smoothed = allLandmarks.map(l => [...l])
  smoothed = allLandmarks.map((lms, hi) =>
    smoothed[hi] ? lerpLandmarks(smoothed[hi], lms) : lms
  )

  smoothed.forEach((landmarks) => {
    const pts = landmarks.map((lm, i) => {
      const zScale = 1 + Math.max(0, -(lm.z ?? 0)) * 2.5
      return { x: (1 - lm.x) * W, y: lm.y * H, r: JOINT_RADII[i] * zScale }
    })

    // パームフィル
    handCtx.save()
    const palmPts = PALM_INDICES.map(i => pts[i])
    handCtx.beginPath()
    handCtx.moveTo(palmPts[0].x, palmPts[0].y)
    palmPts.slice(1).forEach(p => handCtx.lineTo(p.x, p.y))
    handCtx.closePath()
    const palmGrad = handCtx.createRadialGradient(pts[9].x, pts[9].y, 0, pts[9].x, pts[9].y, 60)
    palmGrad.addColorStop(0, 'rgba(255, 160, 80, 0.22)')
    palmGrad.addColorStop(1, 'rgba(180, 60, 10, 0.08)')
    handCtx.fillStyle = palmGrad
    handCtx.fill()
    handCtx.restore()

    // 指カプセル（グロー → 本体）
    FINGER_CHAINS.forEach((chain) => {
      for (let s = 0; s < chain.length - 1; s++) {
        const a = pts[chain[s]]
        const b = pts[chain[s + 1]]

        handCtx.save()
        handCtx.shadowColor = 'rgba(255, 100, 20, 0.85)'
        handCtx.shadowBlur  = 14
        drawCapsule(handCtx, a.x, a.y, a.r * 1.1, b.x, b.y, b.r * 1.1)
        handCtx.fillStyle = 'rgba(255, 80, 10, 0.18)'
        handCtx.fill()
        handCtx.restore()

        drawCapsule(handCtx, a.x, a.y, a.r, b.x, b.y, b.r)
        const grad = handCtx.createLinearGradient(a.x, a.y, b.x, b.y)
        grad.addColorStop(0, 'rgba(255, 200, 140, 0.72)')
        grad.addColorStop(1, 'rgba(220, 120, 60, 0.55)')
        handCtx.fillStyle = grad
        handCtx.fill()
        handCtx.strokeStyle = 'rgba(255, 100, 30, 0.5)'
        handCtx.lineWidth   = 0.8
        handCtx.stroke()
      }
    })

    // 関節ハイライト
    pts.forEach((p, i) => {
      handCtx.save()
      handCtx.shadowColor = i === 0 ? 'rgba(255, 60, 0, 1)' : 'rgba(255, 140, 50, 0.9)'
      handCtx.shadowBlur  = 16
      handCtx.beginPath()
      handCtx.arc(p.x, p.y, p.r * 0.9, 0, Math.PI * 2)
      handCtx.fillStyle = i === 0 ? 'rgba(255, 60, 0, 0.9)' : 'rgba(255, 200, 130, 0.85)'
      handCtx.fill()
      handCtx.restore()
      handCtx.beginPath()
      handCtx.arc(p.x - p.r * 0.25, p.y - p.r * 0.25, p.r * 0.35, 0, Math.PI * 2)
      handCtx.fillStyle = 'rgba(255, 255, 240, 0.55)'
      handCtx.fill()
    })
  })
}

const SE = {
  small:  new Audio('/sounds/punch_small.mp3'),
  medium: new Audio('/sounds/punch_medium.mp3'),
  large:  [new Audio('/sounds/punch1.mp3'), new Audio('/sounds/punch2.mp3')],
}

const GRUNT_SOUNDS = [
  new Audio('/sounds/442602__topschool__ow-sound.mp3'),
  new Audio('/sounds/463347__whisperbandnumber1__fight-grunt-2.wav'),
  new Audio('/sounds/467366__nicklas3799__punch-grunt.wav'),
]

function playVictoryPose() {
  const victoryAction = actionMap['victory_idle'] ?? actionMap['victory']
  if (!mixer || !victoryAction || !idleAction) return

  if (idleAction.isRunning()) idleAction.fadeOut(0.25)
  victoryAction.reset().fadeIn(0.35).play()
}

function resetToFightingIdle() {
  const victoryAction = actionMap['victory_idle'] ?? actionMap['victory']
  if (!mixer || !idleAction) return

  if (victoryAction?.isRunning()) victoryAction.fadeOut(0.15)
  idleAction.reset().fadeIn(0.2).play()
}

function showWhiteFlash() {
  return new Promise((resolve) => {
    const el = document.getElementById('white-flash')
    if (!el) {
      resolve()
      return
    }

    el.classList.remove('active')
    void el.offsetWidth
    el.classList.add('active')
    el.addEventListener('transitionend', resolve, { once: true })
    setTimeout(resolve, 2000)
  })
}

function hideWhiteFlash() {
  return new Promise((resolve) => {
    const el = document.getElementById('white-flash')
    if (!el) {
      resolve()
      return
    }

    el.classList.remove('active')
    el.addEventListener('transitionend', resolve, { once: true })
    setTimeout(resolve, 2200)
  })
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function playToARTransition(line) {
  stopListening()
  chatLocked = true
  setVoiceUIEnabled(false)
  currentPhase = 'transition'

  showAnikiSpeech(line)
  replayBubbleAnimation()
  userReply.classList.remove('visible')
  document.getElementById('voice-input-row')?.style.setProperty('display', 'none')

  await delay(800)

  playVictoryPose()
  await delay(700)
  startCameraTransition(CLOSEUP_CAMERA, 5.0)
  await delay(1800)

  await showWhiteFlash()
  chatOverlay.classList.add('hidden')
  await startARPhase()
}

async function startARPhase() {
  currentPhase = 'ar'
  transitionCameraActive = false
  resetToFightingIdle()
  applyCamera(AR_CAMERA)
  setCharacterLighting('ar')
  initHandCanvas()

  chatOverlay.classList.add('hidden')
  document.getElementById('katsu-meter').style.display = 'flex'

  // カメラは手の検出専用（映像は非表示）
  try {
    const stream = await getPreferredCamera()
    video.srcObject = stream
  } catch (err) {
    console.error('カメラ取得失敗:', err)
  }

  await initMediaPipe()
  await hideWhiteFlash()
  showARHint()
}

function showARHint() {
  const el = document.getElementById('ar-hint')
  if (!el) return
  el.textContent = '👊 カメラに向かってビンタ・パンチで想いをぶつけろ！'
  el.style.display = 'block'
  requestAnimationFrame(() => {
    requestAnimationFrame(() => { el.classList.add('visible') })
  })
  // 5秒後にフェードアウト
  setTimeout(() => hideARHint(), 5000)
}

function hideARHint() {
  const el = document.getElementById('ar-hint')
  if (!el) return
  el.classList.remove('visible')
  el.addEventListener('transitionend', () => { el.style.display = 'none' }, { once: true })
}

async function initMediaPipe() {
  const vision = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
  )
  handLandmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
      delegate: 'GPU',
    },
    runningMode: 'VIDEO',
    numHands: 2,
  })
}

function isOpenHand(landmarks) {
  const palm = landmarks[0]
  return [8, 12, 16, 20].every(i => landmarks[i].y < palm.y - 0.05)
}

let lastVideoTime = -1

function stopARGame() {
  stopAllVoice()
  stopListening()
  clearSweatParticles()

  if (currentPhase === 'clear') return
  currentPhase = 'clear'

  if (handLandmarker) {
    try { handLandmarker.close() } catch { /* ignore */ }
    handLandmarker = null
  }

  const stream = video.srcObject
  if (stream instanceof MediaStream) {
    stream.getTracks().forEach((track) => track.stop())
  }
  video.srcObject = null

  prevWristX = null
  lastVideoTime = -1

  clearHandCanvas()
  if (handCanvas) handCanvas.style.display = 'none'
  document.getElementById('katsu-meter').style.display = 'none'
}

function detectSlap() {
  if (currentPhase !== 'ar') return
  if (!handLandmarker || video.readyState < 2) return
  if (video.currentTime === lastVideoTime) return
  lastVideoTime = video.currentTime

  const results = handLandmarker.detectForVideo(video, performance.now())
  drawHandLandmarks(results.landmarks)
  results.landmarks.forEach(landmarks => {
    const now = performance.now()
    if (now - lastSlapTime < SLAP_COOLDOWN) return
    const wristX = landmarks[0].x
    if (prevWristX !== null) {
      const vx = wristX - prevWristX
      if (isOpenHand(landmarks) && Math.abs(vx) > 0.04) {
        lastSlapTime = now
        onSlap(vx > 0 ? 'right' : 'left')
      }
    }
    prevWristX = wristX
  })
}

function onSlap(direction) {
  if (currentPhase !== 'ar') return
  if (hitCount === 0) hideARHint()
  hitCount++
  const progress = hitCount / MAX_HITS
  const target = anikiModel ?? placeholder

  drawSlapEffect(direction)
  spawnSweat(headBone ?? target, direction, 0.5 + progress * 0.5, camera)
  updateKatsuMeter(progress)
  updateScreenFilter(progress)
  hitShakeT = 0.35

  if (!playHitAnimation(direction, progress)) {
    const tiltTarget = headBone ?? target
    tiltTarget.rotation.z = direction === 'right' ? -0.3 : 0.3
    setTimeout(() => { tiltTarget.rotation.z = 0 }, 200)
  }

  if (anikiModel) {
    const pump = 1 + progress * 0.15
    pumpBones.forEach(({ bone, baseScale }) => {
      bone.scale.set(baseScale.x * pump, baseScale.y * pump, baseScale.z * pump)
    })
    anikiModel.traverse((child) => {
      if (child.isMesh && child.material?.emissive) {
        child.material.emissive.setRGB(progress * 0.4, 0, 0)
      }
    })
  } else {
    placeholder.material.color.setRGB(1, 1 - progress * 0.6, 1 - progress * 0.6)
  }

  const isFinalHit = hitCount >= MAX_HITS
  playSlap(isFinalHit)
  playGruntSound(isFinalHit)

  if (isFinalHit) onFinish()
}

function playSlap(withEcho = false) {
  const progress = hitCount / MAX_HITS
  const audio = progress < 0.4
    ? SE.small
    : progress < 0.8
      ? SE.medium
      : SE.large[Math.floor(Math.random() * SE.large.length)]

  if (withEcho) {
    playWithEcho(audio.src).catch(() => {
      audio.currentTime = 0
      audio.play().catch(() => {})
    })
    return
  }

  audio.currentTime = 0
  audio.play().catch(() => {})
}

function playGruntSound(withEcho = false) {
  const audio = GRUNT_SOUNDS[Math.floor(Math.random() * GRUNT_SOUNDS.length)]

  if (withEcho) {
    playWithEcho(audio.src).catch(() => {
      audio.currentTime = 0
      audio.play().catch(() => {})
    })
    return
  }

  audio.currentTime = 0
  audio.play().catch(() => {})
}

async function onFinish() {
  if (currentPhase !== 'ar') return
  stopBGM()
  stopAllVoice()
  stopARGame()
  resetScreenFilter()

  await delay(2000)

  let finalLine = keyword ? `「${keyword}」、もう怖くねえだろ。` : `お前はもう、強くなった。`
  try {
    const res = await fetch('/api/final-line', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: chatMessages, keyword }),
    })
    if (res.ok) {
      const data = await res.json()
      if (data.line) finalLine = data.line
    }
  } catch { /* フォールバックのまま続行 */ }

  showClearScreen(finalLine)
}

function showClearScreen(finalLine) {
  stopAllVoice()

  // 白オーバーレイ（ゆっくり白くなる）
  const overlay = document.createElement('div')
  overlay.style.cssText = `
    position:fixed;inset:0;z-index:100;
    background:white;opacity:0;
    transition:opacity 4s ease-in;
  `
  document.body.appendChild(overlay)

  // 一言テキスト（白の上に黒文字でゆっくり浮かび上がる）
  const text = document.createElement('div')
  text.style.cssText = `
    position:fixed;inset:0;z-index:101;
    display:flex;flex-direction:column;
    align-items:center;justify-content:center;
    font-family:sans-serif;text-align:center;
    pointer-events:none;
  `
  text.innerHTML = `
    <div style="
      font-size:1.5rem;font-weight:bold;color:#222;
      letter-spacing:0.1em;line-height:1.8;
      opacity:0;
      transition:opacity 1.8s ease 3.8s;
    " id="clear-line">${finalLine}</div>
    <button onclick="location.href='/'" style="
      margin-top:2.5rem;padding:12px 36px;
      font-size:0.85rem;letter-spacing:0.12em;
      background:transparent;color:rgba(0,0,0,0.35);
      border:1px solid rgba(0,0,0,0.2);
      border-radius:2px;cursor:pointer;
      opacity:0;transition:opacity 1s ease 5.8s;
      pointer-events:auto;
    " id="clear-btn">もう一度</button>
  `
  document.body.appendChild(text)

  // ダブルrAFで初期opacity:0を確実に描画してからトランジション開始
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      overlay.style.opacity = '1'
      document.getElementById('clear-line').style.opacity = '1'
      document.getElementById('clear-btn').style.opacity = '1'
    })
  })
}

