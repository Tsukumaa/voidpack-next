'use client'
import { useEffect, useRef } from 'react'
import { useFeatures } from '@/hooks/useFeatures'

// Mode Noël (réglage admin `event_christmas`) : neige légère sur tout le site.
// Canvas fixe sans interaction (pointer-events: none), en pause quand l'onglet est caché.
export function ChristmasEffects() {
  const { features } = useFeatures()
  if (features.event_christmas !== true) return null
  return <Snow />
}

function Snow() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let W = 0, H = 0
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = window.innerWidth; H = window.innerHeight
      canvas.width = W * dpr; canvas.height = H * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    const rand = (a: number, b: number) => a + Math.random() * (b - a)
    const count = Math.round(Math.min(90, Math.max(30, W / 18)) * (reduced ? 0.4 : 1))
    const flakes = Array.from({ length: count }, () => ({
      x: rand(0, W), y: rand(-H, H),
      r: rand(0.8, 2.6), vy: rand(0.35, 1.1), drift: rand(0, Math.PI * 2), driftSpd: rand(0.004, 0.015),
      a: rand(0.35, 0.85),
    }))

    function draw() {
      ctx.clearRect(0, 0, W, H)
      for (const f of flakes) {
        ctx.globalAlpha = f.a
        ctx.fillStyle = '#ffffff'
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill()
      }
    }

    let id = 0
    function loop() {
      for (const f of flakes) {
        f.drift += f.driftSpd
        f.y += f.vy
        f.x += Math.sin(f.drift) * 0.4
        if (f.y > H + 5) { f.y = -5; f.x = rand(0, W) }
        if (f.x < -5) f.x = W + 5
        if (f.x > W + 5) f.x = -5
      }
      draw()
      id = requestAnimationFrame(loop)
    }
    if (reduced) draw() // neige immobile
    else id = requestAnimationFrame(loop)

    const onVisibility = () => {
      if (reduced) return
      cancelAnimationFrame(id)
      if (document.visibilityState === 'visible') id = requestAnimationFrame(loop)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return <canvas ref={ref} aria-hidden="true" className="fixed inset-0 w-full h-full pointer-events-none z-40" />
}

const BULB_COLORS = ['#e2364b', '#f5c95c', '#2fa36b', '#4ad8ff']

// Guirlande lumineuse sous le header (mode Noël)
export function ChristmasGarland() {
  const { features } = useFeatures()
  if (features.event_christmas !== true) return null
  return (
    <div aria-hidden="true" className="pointer-events-none max-w-2xl mx-auto mt-1.5 relative h-3 overflow-hidden">
      <svg className="absolute inset-0 w-full h-full" preserveAspectRatio="none" viewBox="0 0 100 10">
        <path d="M0 2 Q 5 6 10 2 T 20 2 T 30 2 T 40 2 T 50 2 T 60 2 T 70 2 T 80 2 T 90 2 T 100 2"
          fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="absolute inset-0 flex justify-between px-[2.5%]">
        {Array.from({ length: 20 }, (_, i) => (
          <span key={i} className="xmas-bulb block w-1.5 h-2 rounded-full"
            style={{
              marginTop: i % 2 ? 2 : 5,
              background: BULB_COLORS[i % BULB_COLORS.length],
              boxShadow: `0 0 6px ${BULB_COLORS[i % BULB_COLORS.length]}`,
              animationDelay: `${(i % 4) * 0.4}s`,
            }} />
        ))}
      </div>
    </div>
  )
}
