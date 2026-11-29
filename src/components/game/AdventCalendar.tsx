'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { X, Flame, Package, Gift } from 'lucide-react'
import { useGameStore } from '@/store/game'
import { useBoosterCredits } from '@/hooks/useBoosterCredits'
import { CardMedia } from '@/components/game/CardMedia'
import { CardHover } from '@/components/game/CardHover'
import { CardFrame } from '@/components/game/CardFrame'
import { cn } from '@/lib/utils'

export interface AdventRewardView {
  type: 'mana' | 'booster' | 'card'
  label: string
  amount?: number
  count?: number
  imageUrl?: string | null
  rarity?: string
}

interface AdventDayView {
  day: number
  status: 'claimed' | 'open' | 'missed' | 'locked'
  rewards?: AdventRewardView[]
  message?: string
}

export interface AdventState {
  active: boolean
  loggedIn?: boolean
  today: number
  dayCount: number
  startDate: string
  allowLate: boolean
  opened: number
  days: AdventDayView[]
  bonus: { minDays: number; claimed: boolean; claimable: boolean; rewards: AdventRewardView[]; message: string } | null
}

// Nombre de cases à ouvrir (pastille du bouton)
export const adventPending = (s: AdventState | null) =>
  !s?.active ? 0 : s.days.filter(d => d.status === 'open').length + (s.bonus?.claimable ? 1 : 0)

// Styles du site : accent violet (bouton Style), dégradé de la barre d'XP, bouton principal
const ACCENT = '#b97cff'
const XP_GRADIENT = 'linear-gradient(90deg, #4a9e6a, #7b2bff)'
const primaryBtn = 'px-4 py-2 rounded-xl text-sm font-bold transition-opacity hover:opacity-90 text-white bg-gradient-to-r from-[#7b2bff] to-[#4a1fa8] disabled:opacity-50'

const fmt = (n: number) => n.toLocaleString('fr-FR')

// ── Visuels des récompenses ───────────────────────────────────────────────────
function CardReward({ r, className }: { r: AdventRewardView; className?: string }) {
  return (
    <CardHover rarity={r.rarity ?? 'common'} className={cn('relative', className)} style={{ aspectRatio: '0.714' }}>
      {/* Sans le nom de la carte (ni sur la carte, ni en dessous) dans le calendrier */}
      <CardFrame rarity={r.rarity ?? 'common'} glow={false} hideStats style={{ position: 'absolute', inset: 0 }}>
        {r.imageUrl ? <CardMedia src={r.imageUrl} alt={r.label} /> : <div className="w-full h-full bg-black" />}
      </CardFrame>
    </CardHover>
  )
}

// Tuile d'une récompense dans la fenêtre d'ouverture (même présentation que les récompenses de raid)
function RewardTile({ r, index }: { r: AdventRewardView; index: number }) {
  const tile = 'advent-tile-in rounded-xl bg-black/30 border border-white/[0.08] p-4 flex flex-col items-center justify-center text-center'
  const style = { animationDelay: `${120 + index * 110}ms` }

  if (r.type === 'card') return (
    <div className={cn(tile, 'border-[rgba(185,124,255,.28)]')} style={style}>
      <CardReward r={r} className="w-28" />
      <p className="text-white/40 text-[11px] mt-3">Ajoutée à ta collection</p>
    </div>
  )
  if (r.type === 'booster') return (
    <div className={tile} style={style}>
      {r.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={r.imageUrl} alt={r.label} draggable={false} className="h-28 w-auto object-contain select-none drop-shadow-[0_6px_18px_rgba(0,0,0,0.6)]" />
      ) : (
        <Package size={30} strokeWidth={1.5} style={{ color: ACCENT }} />
      )}
      <p className="text-white font-black text-sm mt-2 leading-tight">{r.label}</p>
      <p className="text-white/40 text-[11px] mt-0.5">À ouvrir dans l&apos;onglet Pack</p>
    </div>
  )
  return (
    <div className={tile} style={style}>
      {/* Icône sur la même ligne que le montant (comme les montants de mana du marché) */}
      <p className="flex items-center gap-1.5 text-[#c4b5fd] font-black text-3xl tabular-nums leading-none">
        <Flame size={24} className="text-[#a78bfa] shrink-0" />+{fmt(r.amount ?? 0)}
      </p>
      <p className="text-white/60 text-xs font-bold mt-1.5">mana</p>
    </div>
  )
}

// Contenu d'une case déjà ouverte (petit format, dans la grille)
function DoorContent({ rewards }: { rewards: AdventRewardView[] }) {
  const main = rewards.find(r => r.type === 'card') ?? rewards.find(r => r.type === 'booster') ?? rewards[0]
  if (!main) return <span className="text-[10px] text-white/30">vide</span>
  if (main.type === 'card' && main.imageUrl) return <CardMedia src={main.imageUrl} alt={main.label} />
  if (main.type === 'booster' && main.imageUrl) return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={main.imageUrl} alt={main.label} draggable={false} className="absolute inset-0 m-auto w-[80%] h-[80%] object-contain select-none" />
  )
  if (main.type === 'booster') return (
    <div className="flex flex-col items-center gap-1 px-1 text-center">
      <Package size={16} strokeWidth={1.75} style={{ color: ACCENT }} />
      <span className="text-[9px] sm:text-[10px] font-bold text-white/70 leading-tight">{main.label}</span>
    </div>
  )
  return (
    // Flamme sur la même ligne que le montant (comme dans la fenêtre d'ouverture)
    <div className="flex items-center gap-1 leading-none">
      <Flame size={14} className="text-[#a78bfa] shrink-0" />
      <span className="text-sm font-black text-[#c4b5fd] tabular-nums">{fmt(main.amount ?? 0)}</span>
    </div>
  )
}

// ── Une case : tuile sobre numérotée (mêmes fonds et bordures que le reste du site) ──
function Door({ d, canOpen, opening, justOpened, onOpen }: {
  d: AdventDayView; canOpen: boolean; opening: boolean; justOpened: boolean; onOpen: () => void
}) {
  if (d.status === 'claimed') {
    return (
      <div className={cn('relative w-full aspect-square rounded-xl overflow-hidden flex items-center justify-center bg-white/[0.04] border border-white/[0.08]',
        justOpened && 'advent-flip-in')}
        title={d.rewards?.map(r => r.label).join(' · ')}>
        <DoorContent rewards={d.rewards ?? []} />
        <span className="absolute top-1 left-1.5 text-[10px] font-bold text-white/70 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">{d.day}</span>
      </div>
    )
  }

  const open = d.status === 'open'
  return (
    <button type="button" disabled={!canOpen || opening} onClick={onOpen}
      aria-label={open ? `Ouvrir la case ${d.day}` : `Case ${d.day}`}
      className={cn('w-full aspect-square rounded-xl flex flex-col items-center justify-center border transition-colors',
        open ? 'bg-[rgba(123,43,255,.12)] border-[rgba(185,124,255,.28)]' : 'bg-white/[0.02] border-white/[0.05]',
        canOpen && 'cursor-pointer hover:bg-[rgba(123,43,255,.25)] hover:border-[rgba(185,124,255,.5)]')}>
      <span className={cn('text-xl sm:text-2xl font-black leading-none tabular-nums',
        open ? 'text-[#b97cff]' : d.status === 'missed' ? 'text-white/15 line-through decoration-1' : 'text-white/25')}
        style={{ fontFamily: 'var(--font-cinzel)' }}>
        {opening ? '…' : d.day}
      </span>
      {open && <span className="mt-1 text-[9px] font-bold uppercase tracking-wider text-[#b97cff]/70">Ouvrir</span>}
    </button>
  )
}

// Récompense mise en avant : la carte (promotionnelle) en priorité, sinon un booster, sinon le reste
const mainReward = (rewards: AdventRewardView[]) =>
  rewards.find(r => r.type === 'card') ?? rewards.find(r => r.type === 'booster') ?? rewards[0] ?? null

// ── Dernière case : grande case pleine largeur, bordure irisée qui tourne ────
function FinalDoor({ d, today, canOpen, opening, onOpen }: {
  d: AdventDayView; today: number; canOpen: boolean; opening: boolean; onOpen: () => void
}) {
  const claimed = d.status === 'claimed'
  const open = d.status === 'open'
  const daysLeft = d.day - today
  const main = claimed ? mainReward(d.rewards ?? []) : null

  return (
    <div className="relative mt-3 rounded-2xl p-[2px] overflow-hidden" style={{ opacity: d.status === 'missed' ? 0.5 : 1 }}>
      <div className="finale-door-border" />
      <div className="relative rounded-[14px] overflow-hidden flex items-center gap-4 px-5 py-4 min-h-[124px]"
        style={{ background: 'radial-gradient(ellipse at 20% 50%, rgba(123,43,255,0.28), transparent 60%), #0a0612' }}>
        {/* Numéro */}
        {/* Violet du site, pas d'arc-en-ciel : ça trahirait une carte promo avant l'ouverture */}
        <span className="shrink-0 text-6xl sm:text-7xl font-black leading-none tabular-nums text-[#b97cff]"
          style={{ fontFamily: 'var(--font-cinzel)', textShadow: '0 0 24px rgba(168,85,247,.55)' }}>
          {d.day}
        </span>

        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-white/50">Dernière case</p>
          <p className="text-white font-black text-base sm:text-lg leading-tight mt-0.5">
            {claimed ? (main?.type === 'card' ? 'Carte promotionnelle' : 'Récompense obtenue') : 'Un cadeau t’attend'}
          </p>
          {claimed ? (
            // Autres récompenses éventuelles (mana, boosters), jamais le nom de la carte
            (d.rewards ?? []).some(r => r.type !== 'card') && (
              <p className="text-white/50 text-xs mt-1 truncate">
                {(main?.type === 'card' ? '+ ' : '') + (d.rewards ?? []).filter(r => r.type !== 'card').map(r => r.label).join(' + ')}
              </p>
            )
          ) : open ? (
            <button onClick={onOpen} disabled={!canOpen || opening} className={cn(primaryBtn, 'mt-2.5 advent-btn')}>
              {opening ? 'Ouverture…' : 'Ouvrir la case'}
            </button>
          ) : d.status === 'missed' ? (
            <p className="text-white/40 text-xs mt-1">Case passée</p>
          ) : (
            <p className="text-white/45 text-xs mt-1">
              {daysLeft === 1 ? 'S’ouvre demain' : `S’ouvre dans ${daysLeft} jours`}
            </p>
          )}
        </div>

        {/* Aperçu de la carte une fois obtenue */}
        {main?.type === 'card' && <CardReward r={main} className="w-16 sm:w-20 shrink-0" />}
      </div>
    </div>
  )
}

// ── Cinématique d'ouverture de la dernière case ──────────────────────────────
// 1. rayons + cadeau qui tremble  2. explosion (flash + confettis)  3. la carte arrive de dos,
// se retourne et se pose avec le halo arc-en-ciel  4. titre, nom, autres récompenses, message.
type FinaleStage = 'gift' | 'burst' | 'card' | 'info'
// Couleurs de Noël (rouge, vert, or, blanc) : pas d'arc-en-ciel avant que la carte soit révélée
const CONFETTI_COLORS = ['#e2364b', '#ff5c6c', '#2fa36b', '#4fd18b', '#f5c95c', '#ffe08a', '#ffffff', '#ffffff']
const BULB_COLORS = ['#e2364b', '#f5c95c', '#2fa36b', '#ffffff']

// Guirlande lumineuse en haut de l'écran, dessinée à la taille réelle (pas étirée) :
// festons d'environ 120 px quelle que soit la largeur (téléphone compris), fil torsadé,
// ampoules avec culot, verre, reflet et lueur, qui pendent sous le fil.
function FinaleGarland() {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const n = Math.max(3, Math.round(w / 120))  // nombre de festons
  const seg = w / Math.max(1, n)
  const top = 4                                // point d'accroche (haut de l'écran)
  const sag = Math.min(34, seg * 0.26)         // creux du feston
  const H = top + sag + 26

  // Point sur un feston (courbe quadratique symétrique)
  const at = (k: number, t: number) => ({ x: (k + t) * seg, y: top + 2 * t * (1 - t) * 2 * sag })
  const wire = (dy: number) => Array.from({ length: n }, (_, k) =>
    `${k ? '' : `M0 ${top + dy} `}Q ${(k + 0.5) * seg} ${top + 2 * sag + dy} ${(k + 1) * seg} ${top + dy}`).join(' ')

  const bulbs = w ? Array.from({ length: n * 3 }, (_, i) => {
    const k = Math.floor(i / 3), t = [0.25, 0.5, 0.75][i % 3]
    return { ...at(k, t), color: BULB_COLORS[i % BULB_COLORS.length], tilt: [-9, 0, 9][i % 3] + (i % 2 ? 3 : -3), delay: (i % 5) * 0.32 }
  }) : []

  return (
    <div ref={ref} className="absolute top-0 left-0 right-0" style={{ height: H }}>
      {w > 0 && (
        <svg width={w} height={H} className="absolute inset-0 overflow-visible">
          {/* Fil torsadé (deux brins) */}
          <path d={wire(0)} fill="none" stroke="#1c3524" strokeWidth={2} strokeLinecap="round" />
          <path d={wire(1.2)} fill="none" stroke="#2f5a3d" strokeWidth={1.2} strokeLinecap="round" />
          {bulbs.map((b, i) => (
            <g key={i} className="xmas-bulb" transform={`translate(${b.x} ${b.y}) rotate(${b.tilt})`}
              style={{ animationDelay: `${b.delay}s`, filter: `drop-shadow(0 0 5px ${b.color}) drop-shadow(0 0 2px ${b.color})` }}>
              {/* Culot */}
              <rect x={-2.6} y={0} width={5.2} height={5} rx={1} fill="#4a4f57" />
              <rect x={-2.6} y={1.6} width={5.2} height={0.8} fill="#6b717b" />
              {/* Verre (goutte) */}
              <path d="M0 4.5 C 5.2 6.5 6.2 13 3.6 17 C 2.4 18.8 -2.4 18.8 -3.6 17 C -6.2 13 -5.2 6.5 0 4.5 Z" fill={b.color} />
              {/* Reflet */}
              <ellipse cx={-1.8} cy={9.5} rx={1.1} ry={2.6} fill="#fff" opacity={0.55} />
            </g>
          ))}
        </svg>
      )}
    </div>
  )
}

// Décor de Noël de la cinématique : ciel d'hiver, aurore, étoiles, neige, collines, guirlande
function FinaleBackdrop() {
  const [stars] = useState(() => Array.from({ length: 60 }, () => ({
    left: `${Math.random() * 100}%`, top: `${Math.random() * 60}%`, size: 1 + Math.random() * 1.8,
    dur: `${2 + Math.random() * 3}s`, delay: `${-Math.random() * 4}s`,
  })))
  const [flakes] = useState(() => Array.from({ length: 70 }, () => ({
    left: `${Math.random() * 100}%`, size: 2 + Math.random() * 4, opacity: 0.4 + Math.random() * 0.6,
    dur: `${7 + Math.random() * 8}s`, delay: `${-Math.random() * 15}s`, sway: `${Math.round(Math.random() * 80 - 40)}px`,
  })))
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden pointer-events-none">
      <div className="finale-sky" />
      <div className="finale-aurora" />
      {stars.map((s, i) => (
        <span key={i} className="finale-star"
          style={{ left: s.left, top: s.top, width: s.size, height: s.size, ['--dur' as string]: s.dur, ['--delay' as string]: s.delay } as React.CSSProperties} />
      ))}

      <FinaleGarland />

      {/* Neige qui tombe */}
      {flakes.map((f, i) => (
        <span key={i} className="finale-snowflake"
          style={{ left: f.left, width: f.size, height: f.size, opacity: f.opacity,
            ['--dur' as string]: f.dur, ['--delay' as string]: f.delay, ['--sway' as string]: f.sway } as React.CSSProperties} />
      ))}

      {/* Collines enneigées */}
      <svg className="absolute bottom-0 left-0 w-full h-[24vh] min-h-[120px]" viewBox="0 0 1440 260" preserveAspectRatio="none">
        <path d="M0 150 C 200 90 380 120 560 100 C 760 78 940 130 1120 96 C 1260 72 1360 92 1440 84 L1440 260 L0 260 Z" fill="#9fb3dc" opacity="0.35" />
        <path d="M0 200 C 240 150 460 190 720 165 C 980 140 1200 185 1440 160 L1440 260 L0 260 Z" fill="#e6edfb" />
        <path d="M0 230 C 300 205 620 235 900 215 C 1140 198 1320 222 1440 212 L1440 260 L0 260 Z" fill="#cfdaf2" />
      </svg>
    </div>
  )
}

function FinaleReveal({ rewards, message, onClose }: { rewards: AdventRewardView[]; message: string; onClose: () => void }) {
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [stage, setStage] = useState<FinaleStage>(reduced ? 'info' : 'gift')
  const main = mainReward(rewards)
  const others = rewards.filter(r => r !== main)

  // Enchaînement des étapes
  useEffect(() => {
    if (reduced) return
    const t = [
      setTimeout(() => setStage(s => s === 'gift' ? 'burst' : s), 1550),
      setTimeout(() => setStage(s => s === 'gift' || s === 'burst' ? 'card' : s), 1900),
      setTimeout(() => setStage('info'), 3100),
    ]
    return () => t.forEach(clearTimeout)
  }, [reduced])

  // Confettis : directions et couleurs tirées une fois
  const [confetti] = useState(() => Array.from({ length: 56 }, (_, i) => {
    const angle = (i / 56) * Math.PI * 2 + Math.random() * 0.3
    const dist = 160 + Math.random() * 260
    return {
      dx: `${Math.cos(angle) * dist}px`, dy: `${Math.sin(angle) * dist}px`,
      rot: `${Math.round(Math.random() * 720 - 360)}deg`,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      w: 5 + Math.random() * 6, h: 8 + Math.random() * 10,
      round: Math.random() < 0.35,
      delay: `${Math.random() * 0.12}s`, dur: `${1.1 + Math.random() * 0.6}s`,
    }
  }))

  const showCard = stage === 'card' || stage === 'info'
  // Un clic pendant l'intro passe directement à la carte
  const skip = () => { if (stage === 'gift' || stage === 'burst') setStage('card') }

  return (
    <div className="fixed inset-0 z-[320] flex items-center justify-center overflow-hidden bg-[#050a1e] p-4" onClick={skip}>
      <FinaleBackdrop />
      <div className="finale-rays finale-rays-warm" />

      {/* 1–2 : le cadeau (rouge et or) */}
      {!showCard && (
        <div className={cn('relative w-36 h-36 rounded-full flex items-center justify-center', stage === 'burst' ? 'finale-gift-pop' : 'finale-gift')}
          style={{ background: 'radial-gradient(circle at 35% 30%, #ff6b7d, #d1213b 55%, #7a0f22)', border: '2px solid #f5c95c' }}>
          <Gift size={64} strokeWidth={1.6} className="text-white drop-shadow-[0_0_12px_rgba(255,255,255,.7)]" />
        </div>
      )}

      {/* 2 : explosion */}
      {stage !== 'gift' && !reduced && (
        <>
          <div className="finale-flash" />
          {confetti.map((c, i) => (
            <span key={i} className="finale-confetti"
              style={{
                width: c.w, height: c.round ? c.w : c.h, borderRadius: c.round ? '50%' : 2, background: c.color,
                boxShadow: `0 0 6px ${c.color}`,
                ['--dx' as string]: c.dx, ['--dy' as string]: c.dy, ['--rot' as string]: c.rot,
                ['--delay' as string]: c.delay, ['--dur' as string]: c.dur,
              } as React.CSSProperties} />
          ))}
        </>
      )}

      {/* 3–4 : la carte, puis les infos */}
      {showCard && (
        // Pas de zone qui défile ici : elle couperait le halo flou (rectangle visible) ;
        // c'est la taille de la carte qui s'adapte à la hauteur de l'écran.
        <div className="relative flex flex-col items-center py-4" onClick={e => e.stopPropagation()}>
          {stage === 'info' && (
            <p className="finale-text-in promo-text text-xs sm:text-sm font-black uppercase tracking-[0.35em] mb-4">
              {main?.type === 'card' ? 'Carte promotionnelle' : 'Récompense finale'}
            </p>
          )}

          {main?.type === 'card' ? (
            <div className="relative" style={{ perspective: 1000, width: `clamp(9rem, calc((100dvh - ${others.length ? 25 : 18}rem) * 0.714), 16rem)` }}>
              {/* Halo arc-en-ciel animé (même effet que la vue zoomée des cartes promo) */}
              <div aria-hidden="true" className="promo-halo absolute -inset-2 rounded-[28px] pointer-events-none" />
              <div className={cn('relative w-full', !reduced && 'finale-card')} style={{ aspectRatio: '0.714' }}>
                <div className="finale-face"><CardReward r={main} className="w-full h-full" /></div>
                {!reduced && (
                  <div className="finale-face finale-face-back rounded-xl overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/assets/back.png" alt="" className="w-full h-full object-cover" draggable={false} />
                  </div>
                )}
              </div>
            </div>
          ) : main ? (
            <div className={cn('w-56', !reduced && 'finale-card')}><RewardTile r={main} index={0} /></div>
          ) : null}

          {stage === 'info' && (
            <>
              {others.length > 0 && (
                <div className={cn('grid gap-3 mt-4 w-full max-w-sm', others.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
                  {others.map((r, i) => <RewardTile key={i} r={r} index={i + 1} />)}
                </div>
              )}
              {message && (
                <p className="finale-text-in mt-4 max-w-sm text-sm text-white/75 text-center" style={{ animationDelay: '220ms' }}>{message}</p>
              )}
              <button onClick={onClose} className={cn(primaryBtn, 'finale-text-in mt-6 px-10')} style={{ animationDelay: '320ms' }}>
                Fermer
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export function AdventCalendar({ onClose, onChange }: { onClose: () => void; onChange?: (s: AdventState) => void }) {
  const { profile, setProfile } = useGameStore(s => ({ profile: s.profile, setProfile: s.setProfile }))
  const { loadCredits } = useBoosterCredits()
  const [state, setState]       = useState<AdventState | null>(null)
  const [opening, setOpening]   = useState<number | null>(null)
  const [justOpened, setJustOpened] = useState<number | null>(null)
  const [reveal, setReveal]     = useState<{ day: number; rewards: AdventRewardView[]; message: string } | null>(null)
  const [finale, setFinale]     = useState<{ rewards: AdventRewardView[]; message: string } | null>(null)
  const [error, setError]       = useState('')

  const load = useCallback(async () => {
    const s: AdventState = await fetch('/api/advent', { cache: 'no-store' }).then(r => r.json()).catch(() => null)
    if (s) { setState(s); onChange?.(s) }
  }, [onChange])

  useEffect(() => { load() }, [load])

  async function open(day: number) {
    if (opening != null) return
    setOpening(day); setError('')
    try {
      const res = await fetch('/api/advent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ day }) })
      const data = await res.json()
      if (!res.ok) { setError(data.error ?? 'Erreur'); return }
      if (profile && typeof data.mana === 'number') setProfile({ ...profile, mana: data.mana })
      if ((data.rewards ?? []).some((r: AdventRewardView) => r.type === 'booster')) loadCredits(true)
      setJustOpened(day)
      // Dernière case : cinématique dédiée
      if (state && day === state.dayCount && day > 1) {
        setFinale({ rewards: data.rewards ?? [], message: data.message ?? '' })
        load()
        return
      }
      await load()
      // La case se retourne, puis le contenu s'affiche en grand
      setTimeout(() => setReveal({ day, rewards: data.rewards ?? [], message: data.message ?? '' }), day === 0 ? 0 : 450)
    } finally { setOpening(null) }
  }

  const subtitle = !state?.active ? '' : state.today < 1
    ? `Première case le ${new Date(state.startDate + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`
    : state.today > state.dayCount
      ? `${state.opened} case${state.opened > 1 ? 's' : ''} ouverte${state.opened > 1 ? 's' : ''} sur ${state.dayCount}`
      : `Une case par jour · ${state.opened}/${state.dayCount} ouvertes`

  return (
    // Même cadre que la fenêtre « Style » (ShopModal)
    <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div onClick={e => e.stopPropagation()}
        className="relative w-full sm:w-[560px] max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#0a0612] border border-white/10 overflow-hidden">

        {/* En-tête */}
        <div className="flex-shrink-0 px-5 pt-5 pb-3 border-b border-white/[0.06]">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-black text-white flex items-center gap-2"><Gift size={18} /> Calendrier de l&apos;Avent</h2>
            <button onClick={onClose} className="text-white/40 hover:text-white" aria-label="Fermer"><X size={18} /></button>
          </div>
          {subtitle && <p className="mt-1 text-xs text-white/40">{subtitle}</p>}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {!state ? (
            <p className="text-center text-white/30 text-sm py-16">Chargement…</p>
          ) : !state.active ? (
            <p className="text-center text-white/40 text-sm py-16">Le calendrier n&apos;est pas ouvert pour le moment.</p>
          ) : (
            <>
              {(!state.loggedIn || error) && (
                <p className={cn('text-center text-xs mb-3', error ? 'text-red-300/90' : 'text-white/45')}>
                  {error || 'Connecte-toi avec Twitch pour ouvrir les cases.'}
                </p>
              )}

              {/* La dernière case est sortie de la grille : grande case dédiée juste en dessous */}
              {(() => {
                const last = state.days.length > 1 ? state.days[state.days.length - 1] : null
                const grid = last ? state.days.slice(0, -1) : state.days
                return (
                  <>
                    {/* Lignes centrées (4 cases par ligne sur mobile, 6 sur PC) : la dernière ligne,
                        incomplète (23 cases), est centrée au lieu de laisser un trou à droite */}
                    <div className="flex flex-wrap justify-center gap-2 sm:gap-2.5">
                      {grid.map(d => (
                        <div key={d.day} className="w-[calc((100%-1.5rem)/4)] sm:w-[calc((100%-3.125rem)/6)]">
                          <Door d={d}
                            canOpen={d.status === 'open' && !!state.loggedIn}
                            opening={opening === d.day}
                            justOpened={justOpened === d.day}
                            onOpen={() => open(d.day)} />
                        </div>
                      ))}
                    </div>
                    {last && (
                      <FinalDoor d={last} today={state.today}
                        canOpen={last.status === 'open' && !!state.loggedIn}
                        opening={opening === last.day}
                        onOpen={() => open(last.day)} />
                    )}
                  </>
                )
              })()}

              {/* Bonus d'assiduité */}
              {state.bonus && (
                <div className="mt-5 rounded-2xl p-4 bg-white/[0.03] border border-white/[0.06]">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm font-bold text-white">Bonus d&apos;assiduité</p>
                    <span className={cn('text-xs font-bold tabular-nums', state.bonus.claimed ? 'text-[#6ee7a0]' : 'text-white/50')}>
                      {state.bonus.claimed ? 'Obtenu' : `${Math.min(state.opened, state.bonus.minDays)} / ${state.bonus.minDays}`}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-white/45">
                    {state.bonus.claimed ? 'Tu as reçu : ' : `Ouvre ${state.bonus.minDays} cases pour recevoir : `}
                    <span className="text-white/80 font-semibold">{state.bonus.rewards.map(r => r.label).join(' + ')}</span>
                  </p>
                  {!state.bonus.claimed && (
                    <div className="mt-3 h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, (state.opened / state.bonus.minDays) * 100)}%`, background: XP_GRADIENT }} />
                    </div>
                  )}
                  {state.bonus.claimable && state.loggedIn && (
                    <button onClick={() => open(0)} disabled={opening != null} className={cn(primaryBtn, 'mt-3 w-full')}>
                      {opening === 0 ? 'Ouverture…' : 'Récupérer le bonus'}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Ouverture de la dernière case : cinématique */}
        {finale && <FinaleReveal rewards={finale.rewards} message={finale.message} onClose={() => setFinale(null)} />}

        {/* Ouverture d'une case */}
        {reveal && (
          // Plein écran (et pas seulement la fenêtre du calendrier) : place pour plusieurs récompenses
          <div className="fixed inset-0 z-[310] flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm" onClick={() => setReveal(null)}>
            <div onClick={e => e.stopPropagation()}
              className="advent-pop w-full max-w-sm max-h-full overflow-y-auto rounded-2xl border border-[rgba(185,124,255,.28)] p-5"
              style={{ background: 'radial-gradient(ellipse at 50% 0%, rgba(123,43,255,0.22), rgba(10,6,18,0) 65%), #0a0612' }}>

              {/* Titre */}
              <div className="text-center">
                <div className="mx-auto w-11 h-11 rounded-full flex items-center justify-center bg-[rgba(123,43,255,.18)] border border-[rgba(185,124,255,.35)]">
                  <Gift size={20} style={{ color: ACCENT }} />
                </div>
                <p className="mt-3 text-white font-black text-lg leading-tight">
                  {reveal.day === 0 ? 'Bonus d’assiduité débloqué' : `Case ${reveal.day} ouverte`}
                </p>
                <p className="text-white/50 text-xs mt-0.5">
                  {reveal.rewards.length ? 'Ajouté à ton compte' : 'Cette case était vide… reviens demain !'}
                </p>
              </div>

              {/* Récompenses : une tuile chacune (2 colonnes s'il y en a plusieurs) */}
              {reveal.rewards.length > 0 && (
                <div className={cn('grid gap-3 mt-4', reveal.rewards.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
                  {reveal.rewards.map((r, i) => <RewardTile key={i} r={r} index={i} />)}
                </div>
              )}

              {/* Petit mot de la case */}
              {reveal.message && (
                <p className="advent-tile-in mt-4 rounded-xl bg-white/[0.03] border border-white/[0.06] px-4 py-3 text-sm text-white/75 text-center"
                  style={{ animationDelay: `${120 + reveal.rewards.length * 110}ms` }}>
                  {reveal.message}
                </p>
              )}

              <button onClick={() => setReveal(null)} className={cn(primaryBtn, 'mt-5 w-full')}>Fermer</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
