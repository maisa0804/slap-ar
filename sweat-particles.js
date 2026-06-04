import * as THREE from 'three'

let sweatGroup = null
let dropletTexture = null
const particles = []

function createDropletTexture() {
  const size = 32
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  const glow = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  glow.addColorStop(0, 'rgba(235, 248, 255, 0.95)')
  glow.addColorStop(0.35, 'rgba(190, 220, 245, 0.55)')
  glow.addColorStop(1, 'rgba(140, 180, 220, 0)')

  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.ellipse(size / 2, size / 2, size / 2.8, size / 2.2, 0, 0, Math.PI * 2)
  ctx.fill()

  const tex = new THREE.CanvasTexture(canvas)
  return tex
}

export function initSweatParticles(scene) {
  if (sweatGroup) return
  dropletTexture = createDropletTexture()
  sweatGroup = new THREE.Group()
  sweatGroup.name = 'sweat-particles'
  scene.add(sweatGroup)
}

export function spawnSweat(origin, direction, intensity = 1, camera = null) {
  if (!sweatGroup || !dropletTexture) return

  const worldPos = new THREE.Vector3()
  if (origin?.getWorldPosition) {
    origin.getWorldPosition(worldPos)
  } else {
    worldPos.set(0, 1.4, 0)
  }

  const toCamera = new THREE.Vector3(0, 0.05, 1)
  if (camera?.getWorldPosition) {
    camera.getWorldPosition(toCamera)
    toCamera.sub(worldPos).normalize()
  } else {
    toCamera.normalize()
  }

  const side = direction === 'right' ? 1 : -1
  worldPos.x += side * 0.07
  worldPos.y += 0.02 + (Math.random() - 0.5) * 0.05
  worldPos.z += 0.04

  const count = Math.floor(22 + intensity * 28)
  const flySide = -side

  for (let i = 0; i < count; i++) {
    const isMist = Math.random() < 0.5
    const material = new THREE.SpriteMaterial({
      map: dropletTexture,
      transparent: true,
      opacity: isMist ? 0.25 + Math.random() * 0.15 : 0.4 + Math.random() * 0.25,
      depthWrite: false,
    })

    const sprite = new THREE.Sprite(material)
    const base = isMist ? 0.012 + Math.random() * 0.014 : 0.022 + Math.random() * 0.032
    const scale = base * (0.85 + intensity * 0.45)
    sprite.scale.set(scale, scale * (1.1 + Math.random() * 0.5), 1)

    sprite.position.copy(worldPos)
    sprite.position.x += (Math.random() - 0.5) * 0.08
    sprite.position.y += (Math.random() - 0.5) * 0.07
    sprite.position.z += (Math.random() - 0.5) * 0.06

    const speed = isMist ? 2.2 : 3.4
    const velocity = toCamera.clone().multiplyScalar(speed * (0.75 + Math.random() * 0.65))
    velocity.x += flySide * (0.4 + Math.random() * 1.0)
    velocity.y += 0.2 + Math.random() * 0.7
    velocity.x += (Math.random() - 0.5) * 0.9
    velocity.y += (Math.random() - 0.5) * 0.6
    velocity.z += (Math.random() - 0.5) * 0.25

    const life = isMist ? 0.3 + Math.random() * 0.25 : 0.45 + Math.random() * 0.4

    particles.push({
      sprite,
      velocity,
      life,
      maxLife: life,
      baseOpacity: material.opacity,
    })
    sweatGroup.add(sprite)
  }
}

export function updateSweatParticles(delta) {
  const gravity = -7.5

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]
    p.life -= delta

    if (p.life <= 0) {
      sweatGroup.remove(p.sprite)
      p.sprite.material.dispose()
      particles.splice(i, 1)
      continue
    }

    p.velocity.y += gravity * delta
    p.velocity.multiplyScalar(0.96)
    p.sprite.position.addScaledVector(p.velocity, delta)

    const t = p.life / p.maxLife
    p.sprite.material.opacity = p.baseOpacity * t
    // 手前に来るほど少し大きく（ユーザー方向へ飛んでくる感）
    const grow = 1 + delta * 1.2
    p.sprite.scale.multiplyScalar(grow)
  }
}

export function clearSweatParticles() {
  for (const p of particles) {
    sweatGroup?.remove(p.sprite)
    p.sprite.material.dispose()
  }
  particles.length = 0
}
