// 漫画エフェクト・パーティクル

const effectCanvas = document.getElementById('effect-canvas')
const ctx = effectCanvas.getContext('2d')

function resize() {
  effectCanvas.width = window.innerWidth
  effectCanvas.height = window.innerHeight
}
resize()
window.addEventListener('resize', resize)

const SLAP_TEXTS = ['バキィッ！', '喝ッ！', 'ストレス退散！', 'パコォォーン！', 'ナイス！']

export function drawSlapEffect(direction) {
  const x = effectCanvas.width * (direction === 'right' ? 0.72 : 0.28)
  const y = effectCanvas.height * 0.28

  // 衝撃線
  for (let i = 0; i < 14; i++) {
    const angle = (Math.PI * 2 / 14) * i
    const len = 50 + Math.random() * 50
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len)
    ctx.strokeStyle = '#ffcc00'
    ctx.lineWidth = 2 + Math.random() * 2
    ctx.stroke()
  }

  // テキスト
  const text = SLAP_TEXTS[Math.floor(Math.random() * SLAP_TEXTS.length)]
  ctx.save()
  ctx.font = 'bold 60px sans-serif'
  ctx.textAlign = 'center'
  ctx.lineWidth = 5
  ctx.strokeStyle = '#ffffff'
  ctx.strokeText(text, x, y - 10)
  ctx.fillStyle = '#ff2200'
  ctx.fillText(text, x, y - 10)
  ctx.restore()

  setTimeout(() => ctx.clearRect(0, 0, effectCanvas.width, effectCanvas.height), 400)
}

export function updateScreenFilter(progress) {
  const flicker = progress > 0.85
    ? 1 + Math.sin(Date.now() * 0.03) * 0.15
    : 1

  const saturate = (0.6 + progress * 1.8) * flicker
  const contrast = 1.0 + progress * 0.3
  const hue      = progress * 15

  document.documentElement.style.setProperty(
    '--slap-filter',
    `saturate(${saturate.toFixed(3)}) contrast(${contrast.toFixed(3)}) hue-rotate(${hue.toFixed(1)}deg)`
  )
}

export function resetScreenFilter() {
  document.documentElement.style.setProperty('--slap-filter', 'none')
}

export function updateKatsuMeter(progress) {
  const clamped = Math.min(progress, 1)
  const pct = Math.round(clamped * 100)

  const fill = document.getElementById('katsu-meter-fill')
  const pctEl = document.getElementById('katsu-meter-pct')
  const meter = document.getElementById('katsu-meter')

  if (fill) {
    fill.style.width = `${pct}%`
  }
  if (pctEl) pctEl.textContent = `${pct}%`
  if (meter) {
    meter.classList.toggle('pumped', clamped >= 0.7)
  }
}
