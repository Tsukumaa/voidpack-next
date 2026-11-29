'use client'
import { useEffect, useRef } from 'react'

// Étoiles et braises du fond, sur tout le site.
// Optimisé : chaque particule (halo + cœur) est pré-dessinée une fois dans un petit « sprite »,
// puis on ne fait que drawImage (avant : ~175 dégradés radiaux recréés à chaque image).
// Animation limitée à 30 images/s : le fond bouge lentement, la différence ne se voit pas,
// et les panneaux floutés posés dessus ont deux fois moins de flous à recalculer.

const FRAME_MS = 1000 / 30
const SPRITE = 64 // taille des sprites en px

// Sprite : halo radial (intensité glowAlpha) + cœur plein, rayon du cœur = SPRITE/2 / ratio
function makeSprite(rgb: string, ratio: number, glowAlpha: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = SPRITE
  const g = c.getContext('2d')!
  const R = SPRITE / 2
  const grad = g.createRadialGradient(R, R, 0, R, R, R)
  grad.addColorStop(0, `rgba(${rgb},${glowAlpha})`)
  grad.addColorStop(1, `rgba(${rgb},0)`)
  g.fillStyle = grad
  g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.fill()
  g.fillStyle = `rgb(${rgb})`
  g.beginPath(); g.arc(R, R, R / ratio, 0, Math.PI * 2); g.fill()
  return c
}

export function ParticlesCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!

    let W = window.innerWidth
    let H = window.innerHeight
    canvas.width  = W
    canvas.height = H

    const onResize = () => {
      W = canvas.width  = window.innerWidth
      H = canvas.height = window.innerHeight
    }
    window.addEventListener('resize', onResize)

    const rand  = (a: number, b: number) => a + Math.random() * (b - a)
    const pick  = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)]

    // Teintes pré-calculées (mêmes plages de couleurs qu'avant)
    const starSprites = [
      makeSprite('255,255,255', 3.5, .35),
      makeSprite('190,150,255', 3.5, .35),
      makeSprite('205,165,255', 3.5, .35),
      makeSprite('215,175,255', 3.5, .35),
    ]
    const emberSprites = [
      makeSprite('150,30,255', 5, .45),
      makeSprite('170,45,255', 5, .45),
      makeSprite('185,60,255', 5, .45),
      makeSprite('198,75,255', 5, .45),
    ]

    // Stars
    const stars = Array.from({ length: 120 }, () => ({
      x: rand(0, W), y: rand(0, H),
      size: rand(.4, 2.2), alpha: rand(.15, .85),
      vx: rand(-.06, .06), vy: rand(.02, .12),
      pulse: rand(0, Math.PI * 2), pulseSpeed: rand(.005, .016),
      sprite: Math.random() > .45 ? pick(starSprites.slice(1)) : starSprites[0],
    }))

    // Embers
    const embers = Array.from({ length: 55 }, () => ({
      x: rand(0, W), y: rand(H * .4, H),
      size: rand(.8, 2.8), alpha: rand(.4, .9),
      vx: rand(-.45, .45), vy: rand(-.85, -.18),
      wobble: rand(0, Math.PI * 2), wobbleSpd: rand(.018, .055),
      wobbleAmp: rand(.15, .55), life: rand(.2, 1),
      decay: rand(.0025, .007), vy_acc: .008,
      sprite: pick(emberSprites),
    }))

    let animId = 0
    let last = 0
    function loop(now: number) {
      animId = requestAnimationFrame(loop)
      if (now - last < FRAME_MS) return
      // k : nombre d'images « 60 i/s » écoulées → mêmes vitesses qu'avant malgré 30 i/s
      const k = last ? Math.min(3, (now - last) / (1000 / 60)) : 1
      last = now
      ctx.clearRect(0, 0, W, H)

      // Stars
      for (const s of stars) {
        s.x += s.vx * k; s.y += s.vy * k; s.pulse += s.pulseSpeed * k
        if (s.y > H + 10) { s.y = -10; s.x = rand(0, W) }
        const a = s.alpha * (.6 + .4 * Math.sin(s.pulse))
        const d = s.size * 3.5 * 2
        ctx.globalAlpha = a
        ctx.drawImage(s.sprite, s.x - d / 2, s.y - d / 2, d, d)
      }

      // Embers
      for (const e of embers) {
        for (let i = 0; i < k; i++) {
          e.wobble += e.wobbleSpd
          e.vx += Math.sin(e.wobble) * e.wobbleAmp * .08
          e.vx *= .98; e.vy -= e.vy_acc
          e.x += e.vx; e.y += e.vy; e.life -= e.decay
        }
        if (e.life <= 0) {
          Object.assign(e, {
            x: rand(0, W), y: H + rand(5, 20),
            vx: rand(-.45, .45), vy: rand(-.85, -.18),
            life: rand(.4, 1),
          })
        }
        const d = e.size * 5 * 2
        ctx.globalAlpha = Math.max(0, e.life * e.alpha)
        ctx.drawImage(e.sprite, e.x - d / 2, e.y - d / 2, d, d)
      }
      ctx.globalAlpha = 1
    }
    animId = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(animId)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 w-full h-full pointer-events-none z-[1]"
    />
  )
}
