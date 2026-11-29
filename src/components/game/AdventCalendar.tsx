'use client'
import { useCallback, useEffect, useState } from 'react'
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
      <CardFrame rarity={r.rarity ?? 'common'} name={r.label} glow={false} hideStats style={{ position: 'absolute', inset: 0 }}>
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
      <p className="text-white font-black text-sm mt-3 leading-tight">{r.label}</p>
      <p className="text-white/40 text-[11px] mt-0.5">Ajoutée à ta collection</p>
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
      <Flame size={22} className="text-[#a78bfa]" />
      <p className="text-[#c4b5fd] font-black text-3xl tabular-nums leading-tight mt-1">+{fmt(r.amount ?? 0)}</p>
      <p className="text-white/60 text-xs font-bold">mana</p>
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
    <div className="flex flex-col items-center leading-none">
      <Flame size={15} className="text-[#a78bfa]" />
      <span className="mt-1 text-xs font-black text-[#c4b5fd] tabular-nums">{fmt(main.amount ?? 0)}</span>
    </div>
  )
}

// ── Une case : tuile sobre numérotée (mêmes fonds et bordures que le reste du site) ──
function Door({ d, canOpen, opening, justOpened, onOpen }: {
  d: AdventDayView; canOpen: boolean; opening: boolean; justOpened: boolean; onOpen: () => void
}) {
  if (d.status === 'claimed') {
    return (
      <div className={cn('relative aspect-square rounded-xl overflow-hidden flex items-center justify-center bg-white/[0.04] border border-white/[0.08]',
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
      className={cn('aspect-square rounded-xl flex flex-col items-center justify-center border transition-colors',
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

export function AdventCalendar({ onClose, onChange }: { onClose: () => void; onChange?: (s: AdventState) => void }) {
  const { profile, setProfile } = useGameStore(s => ({ profile: s.profile, setProfile: s.setProfile }))
  const { loadCredits } = useBoosterCredits()
  const [state, setState]       = useState<AdventState | null>(null)
  const [opening, setOpening]   = useState<number | null>(null)
  const [justOpened, setJustOpened] = useState<number | null>(null)
  const [reveal, setReveal]     = useState<{ day: number; rewards: AdventRewardView[]; message: string } | null>(null)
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

              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 sm:gap-2.5">
                {state.days.map(d => (
                  <Door key={d.day} d={d}
                    canOpen={d.status === 'open' && !!state.loggedIn}
                    opening={opening === d.day}
                    justOpened={justOpened === d.day}
                    onOpen={() => open(d.day)} />
                ))}
              </div>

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
