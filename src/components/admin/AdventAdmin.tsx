'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Trash2, Wand2, Gift } from 'lucide-react'

// Éditeur du calendrier de l'avent (onglet Paramètres de l'admin)

type Reward =
  | { type: 'mana'; amount: number }
  | { type: 'booster'; boosterType: string; count: number }
  | { type: 'card'; cardId: string }

interface Day { rewards: Reward[]; message: string }
interface Config {
  startDate: string
  dayCount: number
  allowLate: boolean
  days: Day[]
  bonus: { minDays: number; rewards: Reward[]; message: string }
}
interface CardOpt { id: string; name: string; rarity: string; exclusive?: number | boolean; hidden?: number | boolean }

type BoosterOpt = { id: string; label: string }
// Types de booster : VOID (global) + une entrée par famille (comme les récompenses Twitch)
const VOID_BOOSTER: BoosterOpt = { id: 'void', label: 'VOID Pack' }

const inputCls = 'w-full px-3 py-2 rounded-xl text-sm focus:outline-none text-white placeholder:text-white/30 bg-white/[0.05] border border-white/[0.1] focus:border-[#7b2bff]/60'
const selectCls = 'w-full px-3 py-2 rounded-xl text-sm focus:outline-none text-white bg-[#0a0816] border border-white/[0.1] focus:border-[#7b2bff]/60'
const smallBtn = 'text-xs px-2.5 py-1.5 rounded-lg transition-colors text-white/60 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] inline-flex items-center gap-1'
const primaryBtn = 'px-4 py-2 rounded-xl text-sm font-bold transition-opacity hover:opacity-90 text-white bg-gradient-to-r from-[#7b2bff] to-[#4a1fa8] disabled:opacity-50'

const emptyDay = (): Day => ({ rewards: [], message: '' })

function resizeDays(days: Day[], n: number): Day[] {
  return Array.from({ length: n }, (_, i) => days[i] ?? emptyDay())
}

// Répartition proposée : mana la plupart des jours, un booster de famille tous les 3-4 jours,
// un VOID Pack les 6, 12 et 18, et le dernier jour plus gros.
function presetDays(n: number, boosters: BoosterOpt[]): Day[] {
  const families = boosters.filter(b => b.id !== 'void').map(b => b.id)
  let fam = 0
  return Array.from({ length: n }, (_, i) => {
    const day = i + 1
    if (day === n)          return { rewards: [{ type: 'booster', boosterType: 'void', count: 2 }, { type: 'mana', amount: 150 }], message: 'Joyeux Noël !' }
    if (day % 6 === 0)      return { rewards: [{ type: 'booster', boosterType: 'void', count: 1 }], message: '' }
    if (families.length && (day % 4 === 0 || day % 6 === 3)) return { rewards: [{ type: 'booster', boosterType: families[fam++ % families.length], count: 1 }], message: '' }
    return { rewards: [{ type: 'mana', amount: [30, 40, 50, 60, 80][day % 5] }], message: '' }
  })
}

function RewardsEditor({ rewards, onChange, cards, boosters }: { rewards: Reward[]; onChange: (r: Reward[]) => void; cards: CardOpt[]; boosters: BoosterOpt[] }) {
  const set = (i: number, r: Reward) => onChange(rewards.map((x, k) => k === i ? r : x))
  const changeType = (i: number, type: Reward['type']) => set(i,
    type === 'mana' ? { type, amount: 50 } : type === 'booster' ? { type, boosterType: 'void', count: 1 } : { type, cardId: cards[0]?.id ?? '' })

  return (
    <div className="space-y-1.5">
      {rewards.map((r, i) => (
        <div key={i} className="flex gap-1.5 items-center">
          <select value={r.type} onChange={e => changeType(i, e.target.value as Reward['type'])} className={selectCls + ' !w-[104px] shrink-0'}>
            <option value="mana">Mana</option>
            <option value="booster">Booster</option>
            <option value="card">Carte</option>
          </select>
          {r.type === 'mana' && (
            <input type="number" min={1} value={r.amount} onChange={e => set(i, { ...r, amount: Math.max(1, Number(e.target.value) || 0) })} className={inputCls} />
          )}
          {r.type === 'booster' && (
            <>
              <input type="number" min={1} max={20} value={r.count} title="Nombre"
                onChange={e => set(i, { ...r, count: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} className={inputCls + ' !w-16 shrink-0'} />
              <select value={r.boosterType} onChange={e => set(i, { ...r, boosterType: e.target.value })} className={selectCls}>
                {!boosters.some(b => b.id === r.boosterType) && <option value={r.boosterType}>{r.boosterType}</option>}
                {boosters.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
              </select>
            </>
          )}
          {r.type === 'card' && (
            <select value={r.cardId} onChange={e => set(i, { ...r, cardId: e.target.value })} className={selectCls}>
              {!cards.some(c => c.id === r.cardId) && <option value={r.cardId}>Carte introuvable</option>}
              {cards.map(c => <option key={c.id} value={c.id}>{c.exclusive ? '★ ' : ''}{c.name} ({c.rarity}){c.hidden ? ' · masquée' : ''}</option>)}
            </select>
          )}
          <button onClick={() => onChange(rewards.filter((_, k) => k !== i))} className="p-2 rounded-lg text-red-400 hover:bg-red-900/30 shrink-0" aria-label="Retirer">
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      {rewards.length < 10 && (
        <button onClick={() => onChange([...rewards, { type: 'mana', amount: 50 }])} className={smallBtn}>
          <Plus size={12} /> Récompense
        </button>
      )}
    </div>
  )
}

function rewardSummary(r: Reward, cards: CardOpt[], boosters: BoosterOpt[]): string {
  if (r.type === 'mana') return `${r.amount} mana`
  if (r.type === 'booster') return `${r.count > 1 ? r.count + ' × ' : ''}${boosters.find(b => b.id === r.boosterType)?.label ?? r.boosterType}`
  return cards.find(c => c.id === r.cardId)?.name ?? 'Carte'
}

export function AdventAdmin({ onMsg, active, onToggle }: {
  onMsg: (msg: string, ok?: boolean) => void
  active: boolean
  onToggle: (val: boolean) => void
}) {
  const [config, setConfig] = useState<Config | null>(null)
  const [saved, setSaved]   = useState('')
  const [today, setToday]   = useState(0)
  const [stats, setStats]   = useState<{ players: number; perDay: Record<string, number> }>({ players: 0, perDay: {} })
  const [cards, setCards]   = useState<CardOpt[]>([])
  const [boosters, setBoosters] = useState<BoosterOpt[]>([VOID_BOOSTER])
  const [editing, setEditing] = useState<number | null>(null) // jour en cours d'édition (0 = bonus)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const [a, c, fams] = await Promise.all([
      fetch('/api/admin/advent', { cache: 'no-store' }).then(r => r.ok ? r.json() : null),
      fetch('/api/admin/db', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'select', table: 'custom_cards', data: { select: 'id, name, rarity, hidden, exclusive', order: 'exclusive DESC, name' } }),
      }).then(r => r.json()).then(j => j.data ?? []).catch(() => []),
      fetch('/api/families').then(r => r.ok ? r.json() : []).catch(() => []),
    ])
    setBoosters([VOID_BOOSTER, ...(fams as { key: string; label: string }[])
      .filter(f => f.key && f.key !== 'global' && f.key !== 'void')
      .map(f => ({ id: f.key, label: `${f.label} Pack` }))])
    if (a?.config) { setConfig(a.config); setSaved(JSON.stringify(a.config)); setToday(a.today); setStats(a.stats) }
    setCards(c)
  }, [])

  useEffect(() => { load() }, [load])

  const dirty = useMemo(() => !!config && JSON.stringify(config) !== saved, [config, saved])

  async function save() {
    if (!config) return
    setSaving(true)
    try {
      const res = await fetch('/api/admin/advent', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ config }) })
      const data = await res.json()
      if (!res.ok) { onMsg(data.error ?? 'Erreur', false); return }
      setConfig(data.config); setSaved(JSON.stringify(data.config)); setToday(data.today)
      onMsg('✅ Calendrier sauvegardé')
    } finally { setSaving(false) }
  }

  if (!config) return <p className="text-sm text-white/25">Chargement du calendrier…</p>

  const patch = (p: Partial<Config>) => setConfig(c => c && ({ ...c, ...p }))
  const patchDay = (i: number, d: Partial<Day>) => setConfig(c => c && ({ ...c, days: c.days.map((x, k) => k === i ? { ...x, ...d } : x) }))
  const emptyCount = config.days.filter(d => !d.rewards.length).length
  const statusText = today < 1 ? `commence dans ${1 - today} jour${1 - today > 1 ? 's' : ''}` : today > config.dayCount ? 'terminé' : `case ${today} aujourd'hui`

  return (
    <div>
      <div className="flex items-center gap-2 mb-1 flex-wrap">
        <h3 className="text-sm font-bold text-white flex items-center gap-1.5"><Gift size={14} className="text-[#e2364b]" /> Calendrier de l&apos;Avent</h3>
        {active
          ? <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-green-500/20 text-green-400">Ouvert</span>
          : <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-white/5 text-white/30">Fermé</span>}
        <span className="text-[11px] text-white/35">· {statusText} · {stats.players} joueur{stats.players > 1 ? 's' : ''}</span>
      </div>
      <p className="text-xs mb-4 text-white/40">
        Une case s&apos;ouvre chaque jour à minuit (heure de Paris). Le contenu reste secret jusqu&apos;à l&apos;ouverture.
        Changer la date de début crée un nouveau calendrier : tout le monde repart de zéro.
      </p>

      <div className="space-y-4 p-4 rounded-2xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
        {/* Réglages généraux */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-widest text-white/40">Case 1 le</span>
            <input type="date" value={config.startDate} onChange={e => e.target.value && patch({ startDate: e.target.value })} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-widest text-white/40">Nombre de cases</span>
            <input type="number" min={1} max={31} value={config.dayCount}
              onChange={e => {
                const n = Math.min(31, Math.max(1, Number(e.target.value) || 1))
                patch({ dayCount: n, days: resizeDays(config.days, n), bonus: { ...config.bonus, minDays: Math.min(config.bonus.minDays, n) } })
              }} className={inputCls} />
          </label>
          <label className="col-span-2 flex items-center gap-2 text-xs text-white/70 cursor-pointer py-2">
            <input type="checkbox" checked={config.allowLate} onChange={e => patch({ allowLate: e.target.checked })} className="accent-[#7b2bff]" />
            Rattrapage : les cases des jours passés restent ouvrables
          </label>
        </div>

        {/* Grille des cases */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-[11px] font-bold uppercase tracking-widest text-white/40">
            Cases {emptyCount > 0 && <span className="normal-case tracking-normal text-yellow-300/80 font-semibold">· {emptyCount} vide{emptyCount > 1 ? 's' : ''}</span>}
          </p>
          <button onClick={() => { if (!emptyCount || confirm('Remplacer le contenu de toutes les cases par la répartition proposée ?')) patch({ days: presetDays(config.dayCount, boosters) }) }} className={smallBtn}>
            <Wand2 size={12} /> Remplir automatiquement
          </button>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {config.days.map((d, i) => {
            const day = i + 1
            const isToday = day === today
            return (
              <button key={day} onClick={() => setEditing(editing === day ? null : day)}
                className="text-left rounded-xl p-2 min-h-[70px] transition-colors"
                style={{
                  background: editing === day ? 'rgba(123,43,255,0.18)' : 'rgba(255,255,255,0.03)',
                  border: `1px solid ${editing === day ? 'rgba(123,43,255,0.6)' : isToday ? 'rgba(245,201,92,0.5)' : d.rewards.length ? 'rgba(255,255,255,0.08)' : 'rgba(250,204,21,0.25)'}`,
                }}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-black text-white">{day}</span>
                  <span className="text-[9px] text-white/35">{stats.perDay[day] ?? 0} ouv.</span>
                </div>
                <div className="mt-1 space-y-0.5">
                  {d.rewards.length
                    ? d.rewards.map((r, k) => <p key={k} className="text-[10px] text-white/60 truncate">{rewardSummary(r, cards, boosters)}</p>)
                    : <p className="text-[10px] text-yellow-300/70">vide</p>}
                </div>
              </button>
            )
          })}
          <button onClick={() => setEditing(editing === 0 ? null : 0)}
            className="text-left rounded-xl p-2 min-h-[70px] col-span-3 sm:col-span-6 transition-colors"
            style={{
              background: editing === 0 ? 'rgba(123,43,255,0.18)' : 'rgba(245,201,92,0.06)',
              border: `1px solid ${editing === 0 ? 'rgba(123,43,255,0.6)' : 'rgba(245,201,92,0.3)'}`,
            }}>
            <div className="flex items-center justify-between">
              <span className="text-sm font-black text-[#f5c95c]">Bonus d&apos;assiduité</span>
              <span className="text-[9px] text-white/35">{stats.perDay[0] ?? 0} récupéré{(stats.perDay[0] ?? 0) > 1 ? 's' : ''}</span>
            </div>
            <p className="text-[10px] text-white/60 mt-1">
              {config.bonus.minDays > 0 && config.bonus.rewards.length
                ? `Après ${config.bonus.minDays} cases : ${config.bonus.rewards.map(r => rewardSummary(r, cards, boosters)).join(', ')}`
                : 'Aucun bonus'}
            </p>
          </button>
        </div>

        {/* Édition d'une case */}
        {editing != null && (
          <div className="rounded-xl p-3 space-y-3" style={{ background: 'rgba(123,43,255,0.08)', border: '1px solid rgba(123,43,255,0.3)' }}>
            <p className="text-sm font-bold text-white">{editing === 0 ? 'Bonus d’assiduité' : `Case ${editing}`}</p>
            {editing === 0 ? (
              <>
                <label className="flex items-center gap-2 text-xs text-white/70">
                  Débloqué après
                  <input type="number" min={0} max={config.dayCount} value={config.bonus.minDays}
                    onChange={e => patch({ bonus: { ...config.bonus, minDays: Math.min(config.dayCount, Math.max(0, Number(e.target.value) || 0)) } })}
                    className={inputCls + ' !w-20'} />
                  cases ouvertes (0 = pas de bonus)
                </label>
                <RewardsEditor rewards={config.bonus.rewards} cards={cards} boosters={boosters} onChange={rewards => patch({ bonus: { ...config.bonus, rewards } })} />
                <input value={config.bonus.message} onChange={e => patch({ bonus: { ...config.bonus, message: e.target.value } })}
                  placeholder="Petit mot affiché à l'ouverture (optionnel)" maxLength={300} className={inputCls} />
              </>
            ) : (
              <>
                <RewardsEditor rewards={config.days[editing - 1].rewards} cards={cards} boosters={boosters} onChange={rewards => patchDay(editing - 1, { rewards })} />
                <input value={config.days[editing - 1].message} onChange={e => patchDay(editing - 1, { message: e.target.value })}
                  placeholder="Petit mot affiché à l'ouverture (optionnel)" maxLength={300} className={inputCls} />
              </>
            )}
            <p className="text-[11px] text-white/35">
              Carte promo : la créer dans l&apos;onglet Cartes en rareté <strong className="text-white/60">promo</strong> ou cochée <strong className="text-white/60">Exclusive</strong> (★) pour qu&apos;elle n&apos;apparaisse pas dans les boosters.
            </p>
          </div>
        )}

        <div className="flex gap-2 flex-wrap pt-1">
          <button onClick={save} disabled={saving || !dirty} className={primaryBtn}>
            {saving ? 'Sauvegarde…' : dirty ? 'Sauvegarder le calendrier' : 'Sauvegardé'}
          </button>
          <button onClick={() => onToggle(!active)}
            className="px-4 py-2 rounded-xl text-sm font-bold transition-colors"
            style={active
              ? { background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', color: '#f87171' }
              : { background: 'rgba(47,163,107,0.15)', border: '1px solid rgba(47,163,107,0.4)', color: '#4ade80' }}>
            {active ? 'Fermer le calendrier' : 'Ouvrir le calendrier'}
          </button>
        </div>
        {dirty && <p className="text-[11px] text-yellow-300/80">Modifications non sauvegardées.</p>}
      </div>
    </div>
  )
}
