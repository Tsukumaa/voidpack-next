import { db, dbClient } from '@/lib/db'
import { settings, customCards, families } from '@/lib/db/schema'
import { eq, inArray } from 'drizzle-orm'

// Calendrier de l'avent : réglages dans settings (clé ADVENT_CONFIG_KEY, JSON),
// activation par l'événement ADVENT_KEY (onglet Paramètres de l'admin).
export const ADVENT_KEY        = 'event_advent'
export const CHRISTMAS_KEY     = 'event_christmas'
export const ADVENT_CONFIG_KEY = 'advent_config'
export const ADVENT_BONUS_DAY  = 0 // case bonus (assiduité)
export const ADVENT_MAX_DAYS   = 31

export type AdventReward =
  | { type: 'mana';    amount: number }
  | { type: 'booster'; boosterType: string; count: number }
  | { type: 'card';    cardId: string }

export interface AdventDay {
  rewards: AdventReward[]
  message: string // petit mot affiché à l'ouverture (optionnel)
}

export interface AdventConfig {
  startDate: string   // YYYY-MM-DD (heure de Paris) : jour où la case 1 s'ouvre
  dayCount:  number   // nombre de cases (24 par défaut)
  allowLate: boolean  // rattrapage : les cases des jours passés restent ouvrables
  days:      AdventDay[]
  bonus:     { minDays: number; rewards: AdventReward[]; message: string } // minDays 0 = pas de bonus
}

// Types de booster : 'void' (global) ou la clé d'une famille (comme les récompenses Twitch)
const BOOSTER_TYPE_RE = /^[a-z0-9_-]{1,40}$/

export function defaultAdventConfig(): AdventConfig {
  const year = Number(parisDay().slice(0, 4))
  return {
    startDate: `${year}-12-01`,
    dayCount:  24,
    allowLate: true,
    days: Array.from({ length: 24 }, () => ({ rewards: [], message: '' })),
    bonus: { minDays: 20, rewards: [], message: '' },
  }
}

const int = (v: unknown, def: number, min: number, max: number) => {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}

function parseReward(r: unknown): AdventReward | null {
  if (!r || typeof r !== 'object') return null
  const o = r as Record<string, unknown>
  switch (o.type) {
    case 'mana': {
      const amount = int(o.amount, 0, 0, 1_000_000)
      return amount > 0 ? { type: 'mana', amount } : null
    }
    case 'booster': {
      const boosterType = BOOSTER_TYPE_RE.test(String(o.boosterType)) ? String(o.boosterType) : 'void'
      return { type: 'booster', boosterType, count: int(o.count, 1, 1, 20) }
    }
    case 'card':  return typeof o.cardId  === 'string' && o.cardId  ? { type: 'card',  cardId:  o.cardId }  : null
    default: return null
  }
}

const parseRewards = (v: unknown): AdventReward[] =>
  (Array.isArray(v) ? v : []).map(parseReward).filter((r): r is AdventReward => !!r).slice(0, 10)

const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '')

// Lecture tolérante : toute config (même partielle ou ancienne) donne un objet valide
export function parseAdventConfig(json: string | null | undefined): AdventConfig {
  const def = defaultAdventConfig()
  let raw: Record<string, unknown> = {}
  try { raw = JSON.parse(json || '{}') ?? {} } catch { /* config illisible : défauts */ }
  const startDate = typeof raw.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.startDate) ? raw.startDate : def.startDate
  const dayCount  = int(raw.dayCount, def.dayCount, 1, ADVENT_MAX_DAYS)
  const rawDays   = Array.isArray(raw.days) ? raw.days : []
  const days = Array.from({ length: dayCount }, (_, i) => {
    const d = (rawDays[i] ?? {}) as Record<string, unknown>
    return { rewards: parseRewards(d.rewards), message: str(d.message) }
  })
  const b = (raw.bonus ?? {}) as Record<string, unknown>
  return {
    startDate, dayCount,
    allowLate: raw.allowLate !== false,
    days,
    bonus: { minDays: int(b.minDays, def.bonus.minDays, 0, dayCount), rewards: parseRewards(b.rewards), message: str(b.message) },
  }
}

export async function getAdventConfig(): Promise<AdventConfig> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, ADVENT_CONFIG_KEY)).limit(1)
  return parseAdventConfig(row?.value)
}

export async function isAdventActive(): Promise<boolean> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, ADVENT_KEY)).limit(1)
  return row?.value === 'true'
}

// ── Dates (heure de Paris : la communauté est française) ──────────────────────
export function parisDay(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

const dayNumber = (ymd: string) => Math.round(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) / 86400_000)

// Numéro de la case du jour (1 = startDate). 0 ou moins : pas commencé ; > dayCount : terminé.
export function currentAdventDay(config: AdventConfig, now = new Date()): number {
  return dayNumber(parisDay(now)) - dayNumber(config.startDate) + 1
}

// Case ouvrable aujourd'hui ? (déjà ouverte ou non, c'est vérifié à part)
export function isDayOpenable(config: AdventConfig, day: number, today: number): boolean {
  if (day < 1 || day > config.dayCount || day > today) return false
  return config.allowLate || day === today
}

// ── Distribution ──────────────────────────────────────────────────────────────
type Stmt = { sql: string; args: (string | number | null)[] }

// Ajoute à un joueur les récompenses d'une case, en une seule transaction.
// refBase rend chaque booster unique (source_ref) : pas de doublon en cas de nouvel essai.
export async function grantAdventRewards(userId: string, rewards: AdventReward[], refBase: string): Promise<void> {
  const stmts: Stmt[] = []
  const cardIds  = rewards.flatMap(r => r.type === 'card' ? [r.cardId] : [])
  const cards = cardIds.length
    ? await db.select({ id: customCards.id, rarity: customCards.rarity, family: customCards.family })
      .from(customCards).where(inArray(customCards.id, cardIds))
    : []

  rewards.forEach((r, i) => {
    if (r.type === 'mana') {
      stmts.push({ sql: `UPDATE player_profiles SET mana = mana + ? WHERE user_id = ?`, args: [r.amount, userId] })
    } else if (r.type === 'booster') {
      for (let k = 0; k < r.count; k++) {
        stmts.push({
          sql: `INSERT INTO booster_credits (user_id, booster_type, source, source_ref) VALUES (?, ?, 'advent', ?)
                ON CONFLICT(source_ref) DO NOTHING`,
          args: [userId, r.boosterType, `${refBase}:${i}:${k}`],
        })
      }
    } else if (r.type === 'card') {
      const c = cards.find(x => x.id === r.cardId)
      if (!c) return // carte supprimée entre-temps
      stmts.push({
        sql: `INSERT INTO player_cards (user_id, card_id, rarity, family, count) VALUES (?, ?, ?, ?, 1)
              ON CONFLICT(user_id, card_id) DO UPDATE SET count = count + 1, last_obtained_at = datetime('now')`,
        args: [userId, c.id, c.rarity, c.family],
      })
    }
  })

  if (stmts.length) await dbClient.batch(stmts, 'write')
}

// ── Affichage ─────────────────────────────────────────────────────────────────
export interface AdventRewardView {
  type: AdventReward['type']
  label: string            // ex. « 50 mana », « 2 × Harmony Pack », nom de la carte
  amount?: number
  count?: number
  boosterType?: string
  imageUrl?: string | null
  rarity?: string
  id?: string
}

// Décrit des récompenses pour l'affichage (noms et images des cartes)
export async function describeRewards(rewards: AdventReward[]): Promise<AdventRewardView[]> {
  const cardIds  = rewards.flatMap(r => r.type === 'card' ? [r.cardId] : [])
  const boosterTypes = [...new Set(rewards.flatMap(r => r.type === 'booster' ? [r.boosterType] : []))]
  const [cards, fams, images] = await Promise.all([
    cardIds.length
      ? db.select({ id: customCards.id, name: customCards.name, rarity: customCards.rarity, imageUrl: customCards.imageUrl })
        .from(customCards).where(inArray(customCards.id, cardIds))
      : Promise.resolve([]),
    boosterTypes.length
      ? db.select({ key: families.key, label: families.label }).from(families).where(inArray(families.key, boosterTypes))
      : Promise.resolve([]),
    // Visuel du booster : même réglage que l'écran des packs (booster_image_<type>)
    boosterTypes.length
      ? db.select({ key: settings.key, value: settings.value }).from(settings)
        .where(inArray(settings.key, boosterTypes.map(t => `booster_image_${t}`)))
      : Promise.resolve([]),
  ])
  return rewards.map((r): AdventRewardView => {
    switch (r.type) {
      case 'mana':    return { type: 'mana', amount: r.amount, label: `${r.amount} mana` }
      case 'booster': {
        const name = r.boosterType === 'void' ? 'VOID Pack' : `${fams.find(f => f.key === r.boosterType)?.label ?? r.boosterType} Pack`
        const imageUrl = images.find(i => i.key === `booster_image_${r.boosterType}`)?.value || null
        return { type: 'booster', count: r.count, boosterType: r.boosterType, imageUrl, label: r.count > 1 ? `${r.count} × ${name}` : name }
      }
      case 'card': {
        const c = cards.find(x => x.id === r.cardId)
        return { type: 'card', id: r.cardId, label: c?.name ?? 'Carte', rarity: c?.rarity, imageUrl: c?.imageUrl ?? null }
      }
    }
  })
}
