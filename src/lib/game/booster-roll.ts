import { DROP_RATES, PITY, RARITY_RANK } from '@/lib/game/drop-rates'

// Tirage d'un booster : utilisé par /api/booster/open (et testable seul, sans base de données).

type PoolCard = { rarity: string }

// Raretés connues des taux ; une rareté inconnue est rangée avec les communes
export const bucketOf = (rarity: string) => (rarity in DROP_RATES ? rarity : 'common')
const rankOf = (c: PoolCard) => RARITY_RANK[bucketOf(c.rarity)] ?? 0

// Carte au hasard d'une liste, en évitant les doublons dans le même booster si possible
function pickOf<T>(list: T[], used: Set<T>, random: () => number): T {
  const fresh = list.filter(c => !used.has(c))
  const from = fresh.length ? fresh : list
  return from[Math.floor(random() * from.length)]
}

export interface PityCounters {
  sinceLegendary: number // boosters consécutifs sans Legendary ni VOID
  sinceVoid: number      // boosters consécutifs sans VOID
}

export interface BoosterRoll<T> {
  cards: T[]
  gotLegendary: boolean // Legendary ou VOID dans le booster (remet le compteur Legendary à 0)
  gotVoid: boolean
}

// 1. Chaque carte : rareté tirée selon DROP_RATES (parmi celles présentes dans le pool,
//    taux renormalisés pour un booster de famille incomplet), puis une carte de cette rareté.
// 2. Au moins une Rare ou mieux par booster.
// 3. Pity : le PITY.legendary-ième booster d'affilée sans Legendary+ en contient une,
//    le PITY.void-ième sans VOID en contient une (la carte la plus faible est remplacée).
export function rollBooster<T extends PoolCard>(
  pool: T[], count: number, pity: PityCounters, random: () => number = Math.random,
): BoosterRoll<T> {
  const byRarity = new Map<string, T[]>()
  for (const c of pool) {
    const b = bucketOf(c.rarity)
    if (!byRarity.has(b)) byRarity.set(b, [])
    byRarity.get(b)!.push(c)
  }
  const rarities = [...byRarity.keys()]
  const total = rarities.reduce((s, r) => s + DROP_RATES[r], 0)

  const used = new Set<T>()
  const picked: T[] = []
  for (let i = 0; i < count; i++) {
    let x = random() * total
    let rarity = rarities[rarities.length - 1]
    for (const r of rarities) { x -= DROP_RATES[r]; if (x <= 0) { rarity = r; break } }
    const c = pickOf(byRarity.get(rarity)!, used, random)
    picked.push(c); used.add(c)
  }

  // Remplace la carte la plus faible du booster par une carte de la rareté voulue
  const forceRarity = (rarity: string) => {
    const list = byRarity.get(rarity)
    if (!list?.length || !picked.length) return false
    let low = 0
    picked.forEach((c, i) => { if (rankOf(c) < rankOf(picked[low])) low = i })
    used.delete(picked[low])
    picked[low] = pickOf(list, used, random); used.add(picked[low])
    return true
  }

  if (!picked.some(c => rankOf(c) >= RARITY_RANK.rare)) {
    const better = ['rare', 'epic', 'legendary', 'void'].find(r => byRarity.has(r))
    if (better) forceRarity(better)
  }

  if (pity.sinceVoid + 1 >= PITY.void && !picked.some(c => bucketOf(c.rarity) === 'void')) forceRarity('void')
  if (pity.sinceLegendary + 1 >= PITY.legendary && !picked.some(c => rankOf(c) >= RARITY_RANK.legendary)) {
    if (!forceRarity('legendary')) forceRarity('void')
  }

  return {
    cards: picked,
    gotLegendary: picked.some(c => rankOf(c) >= RARITY_RANK.legendary),
    gotVoid: picked.some(c => bucketOf(c.rarity) === 'void'),
  }
}
