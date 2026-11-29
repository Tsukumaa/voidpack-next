'use client'
import { useEffect, useRef, useState } from 'react'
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
    let last = 0
    // 30 images/s : la neige tombe lentement, la différence ne se voit pas (k garde la même vitesse)
    function loop(now: number) {
      id = requestAnimationFrame(loop)
      if (now - last < 1000 / 30) return
      const k = last ? Math.min(3, (now - last) / (1000 / 60)) : 1
      last = now
      for (const f of flakes) {
        f.drift += f.driftSpd * k
        f.y += f.vy * k
        f.x += Math.sin(f.drift) * 0.4 * k
        if (f.y > H + 5) { f.y = -5; f.x = rand(0, W) }
        if (f.x < -5) f.x = W + 5
        if (f.x > W + 5) f.x = -5
      }
      draw()
    }
    if (reduced) draw() // neige immobile
    else id = requestAnimationFrame(loop)

    const onVisibility = () => {
      if (reduced) return
      cancelAnimationFrame(id)
      last = 0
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

type Pt = { x: number; y: number }
type Swag = { a: Pt; c: Pt; b: Pt } // courbe quadratique a → b, point de contrôle c
type Garland = { w: number; h: number; swags: Swag[]; bulbs: { x: number; y: number; color: string; delay: number }[] }

const BULB_SPACING = 21 // px entre deux ampoules le long du fil

const quad = (s: Swag, t: number): Pt => ({
  x: (1 - t) ** 2 * s.a.x + 2 * (1 - t) * t * s.c.x + t * t * s.b.x,
  y: (1 - t) ** 2 * s.a.y + 2 * (1 - t) * t * s.c.y + t * t * s.b.y,
})

// Construit la guirlande à partir des éléments réels du header : le fil passe sous chaque
// pilule / bouton (accroché à ses coins arrondis) et pend en festons entre eux.
function buildGarland(row: HTMLElement): Garland {
  const box = row.getBoundingClientRect()
  // Éléments du header : bloc profil + chaque bouton du groupe d'actions
  const els: HTMLElement[] = []
  for (const child of Array.from(row.children) as HTMLElement[]) {
    if (child.dataset.garland != null) continue
    // Groupe d'actions (data-garland-group) : on s'accroche à chacun de ses boutons
    if (child.dataset.garlandGroup != null) els.push(...(Array.from(child.children) as HTMLElement[]))
    else els.push(child)
  }
  const rects = els.map(e => e.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0).sort((a, b) => a.left - b.left)

  // Points d'accroche : les deux coins bas arrondis de chaque élément
  const anchors: Pt[] = []
  for (const r of rects) {
    const inset = Math.min(r.height / 2, 14)
    anchors.push({ x: r.left - box.left + inset, y: r.bottom - box.top - 2 })
    anchors.push({ x: r.right - box.left - inset, y: r.bottom - box.top - 2 })
  }

  const swags: Swag[] = []
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i], b = anchors[i + 1]
    const dist = b.x - a.x
    if (dist <= 2) continue
    // Sous un élément : fil presque tendu ; entre deux éléments : feston qui pend
    const under = i % 2 === 0
    const sag = under ? Math.min(6, dist * 0.08) : Math.max(7, Math.min(18, dist * 0.16))
    swags.push({ a, b, c: { x: (a.x + b.x) / 2, y: Math.max(a.y, b.y) + sag * 2 } })
  }

  // Ampoules réparties régulièrement le long du fil (longueur approchée par échantillonnage)
  const bulbs: Garland['bulbs'] = []
  let carry = BULB_SPACING / 2, n = 0
  for (const s of swags) {
    let prev = s.a
    for (let k = 1; k <= 40; k++) {
      const p = quad(s, k / 40)
      carry -= Math.hypot(p.x - prev.x, p.y - prev.y)
      if (carry <= 0) {
        bulbs.push({ x: p.x, y: p.y, color: BULB_COLORS[n % BULB_COLORS.length], delay: (n % 5) * 0.35 })
        n++; carry += BULB_SPACING
      }
      prev = p
    }
  }
  const maxY = Math.max(0, ...swags.map(s => s.c.y), ...anchors.map(a => a.y))
  return { w: box.width, h: maxY + 14, swags, bulbs }
}

// Guirlande lumineuse accrochée au header (mode Noël). À placer DANS la rangée du header
// (conteneur en position relative) : elle se cale sur ses éléments et se recalcule quand ils changent.
export function ChristmasGarland({ rowRef }: { rowRef: React.RefObject<HTMLElement | null> }) {
  const { features } = useFeatures()
  const active = features.event_christmas === true
  const [g, setG] = useState<Garland | null>(null)

  useEffect(() => {
    const row = rowRef.current
    if (!active || !row) { setG(null); return }
    let raf = 0
    const update = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setG(buildGarland(row))) }
    update()
    // Taille du header, apparition / disparition de boutons (connexion, bouton Avent…)
    const ro = new ResizeObserver(update)
    const observeAll = () => { ro.disconnect(); ro.observe(row); row.querySelectorAll(':scope > *, :scope > div > *').forEach(e => ro.observe(e)) }
    observeAll()
    const mo = new MutationObserver(() => { observeAll(); update() })
    mo.observe(row, { childList: true, subtree: true })
    window.addEventListener('resize', update)
    // Polices chargées après coup : la largeur des pilules change
    document.fonts?.ready.then(update).catch(() => {})
    return () => { cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); window.removeEventListener('resize', update) }
  }, [active, rowRef])

  if (!active || !g) return null
  return (
    <svg data-garland="" aria-hidden="true" width={g.w} height={g.h}
      className="absolute left-0 top-0 pointer-events-none overflow-visible z-[1]">
      {g.swags.map((s, i) => (
        <path key={i} d={`M${s.a.x} ${s.a.y} Q${s.c.x} ${s.c.y} ${s.b.x} ${s.b.y}`}
          fill="none" stroke="rgba(28,60,40,0.95)" strokeWidth={1.4} strokeLinecap="round" />
      ))}
      {g.bulbs.map((b, i) => (
        // Ampoule qui pend sous le fil : petit culot + verre
        <g key={i} className="xmas-bulb" style={{ animationDelay: `${b.delay}s`, filter: `drop-shadow(0 0 3px ${b.color})` }}>
          <rect x={b.x - 1.2} y={b.y - 0.5} width={2.4} height={2.2} rx={0.5} fill="#3a3a3a" />
          <ellipse cx={b.x} cy={b.y + 4.3} rx={2.3} ry={3.1} fill={b.color} />
        </g>
      ))}
    </svg>
  )
}
