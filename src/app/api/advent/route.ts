import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { adventClaims, playerProfiles } from '@/lib/db/schema'
import { and, eq } from 'drizzle-orm'
import {
  ADVENT_BONUS_DAY, currentAdventDay, describeRewards, getAdventConfig, grantAdventRewards,
  isAdventActive, isDayOpenable, type AdventReward,
} from '@/lib/game/advent'

export const dynamic = 'force-dynamic'

// État du calendrier pour le joueur : cases ouvertes (avec leur contenu), ouvrables, à venir.
// Le contenu des cases non ouvertes reste secret (surprise).
export async function GET() {
  if (!await isAdventActive()) return NextResponse.json({ active: false })
  const [session, config] = await Promise.all([auth(), getAdventConfig()])
  const uid = session?.user?.id ?? null
  const today = currentAdventDay(config)

  const claims = uid
    ? await db.select().from(adventClaims).where(and(eq(adventClaims.edition, config.startDate), eq(adventClaims.userId, uid)))
    : []
  const byDay = new Map(claims.map(c => [c.day, c]))
  const parse = (json: string): AdventReward[] => { try { return JSON.parse(json) } catch { return [] } }

  const days = await Promise.all(config.days.map(async (d, i) => {
    const day = i + 1
    const claim = byDay.get(day)
    if (claim) return { day, status: 'claimed' as const, rewards: await describeRewards(parse(claim.rewards)), message: d.message }
    const status = isDayOpenable(config, day, today) ? 'open' : day <= today ? 'missed' : 'locked'
    return { day, status }
  }))

  const opened = claims.filter(c => c.day !== ADVENT_BONUS_DAY).length
  const bonusClaim = byDay.get(ADVENT_BONUS_DAY)
  const hasBonus = config.bonus.minDays > 0 && config.bonus.rewards.length > 0

  return NextResponse.json({
    active: true,
    loggedIn: !!uid,
    today,
    dayCount: config.dayCount,
    startDate: config.startDate,
    allowLate: config.allowLate,
    opened,
    days,
    // Bonus d'assiduité : affiché d'avance pour motiver
    bonus: hasBonus ? {
      minDays: config.bonus.minDays,
      claimed: !!bonusClaim,
      claimable: !bonusClaim && opened >= config.bonus.minDays,
      rewards: await describeRewards(config.bonus.rewards),
      message: config.bonus.message,
    } : null,
  })
}

// Ouvre une case : { day } (0 = bonus d'assiduité)
export async function POST(req: NextRequest) {
  const session = await auth()
  const uid = session?.user?.id
  if (!uid) return NextResponse.json({ error: 'Connecte-toi pour ouvrir le calendrier.' }, { status: 401 })
  if (!await isAdventActive()) return NextResponse.json({ error: 'Le calendrier n’est pas ouvert.' }, { status: 400 })

  const body = await req.json().catch(() => ({}))
  const day = Math.floor(Number(body?.day))
  const config = await getAdventConfig()
  const today = currentAdventDay(config)
  const edition = config.startDate

  let rewards: AdventReward[]
  let message = ''
  if (day === ADVENT_BONUS_DAY) {
    const { minDays, rewards: bonusRewards } = config.bonus
    if (minDays <= 0 || !bonusRewards.length) return NextResponse.json({ error: 'Pas de bonus pour ce calendrier.' }, { status: 400 })
    const claims = await db.select({ day: adventClaims.day }).from(adventClaims)
      .where(and(eq(adventClaims.edition, edition), eq(adventClaims.userId, uid)))
    const opened = claims.filter(c => c.day !== ADVENT_BONUS_DAY).length
    if (opened < minDays) return NextResponse.json({ error: `Ouvre encore ${minDays - opened} case(s) pour débloquer le bonus.` }, { status: 400 })
    rewards = bonusRewards
    message = config.bonus.message
  } else {
    if (!isDayOpenable(config, day, today)) {
      return NextResponse.json({ error: day > today ? 'Patience, cette case n’est pas encore ouverte !' : 'Cette case n’est plus disponible.' }, { status: 400 })
    }
    rewards = config.days[day - 1].rewards
    message = config.days[day - 1].message
  }

  // La ligne est posée d'abord : la clé primaire bloque les doubles clics / onglets multiples
  const inserted = await db.insert(adventClaims)
    .values({ edition, userId: uid, day, rewards: JSON.stringify(rewards) })
    .onConflictDoNothing()
    .returning({ day: adventClaims.day })
  if (!inserted.length) return NextResponse.json({ error: 'Case déjà ouverte.' }, { status: 409 })

  try {
    // L'horodatage rend la référence unique même si l'admin a remis la case à zéro
    // (sinon les boosters du nouvel essai étaient ignorés en silence, ON CONFLICT DO NOTHING).
    // Les doubles clics restent bloqués par la clé primaire de advent_claims, juste au-dessus.
    await grantAdventRewards(uid, rewards, `advent:${edition}:${uid}:${day}:${Date.now()}`)
  } catch (e) {
    // Échec : on libère la case pour que le joueur puisse réessayer
    await db.delete(adventClaims).where(and(eq(adventClaims.edition, edition), eq(adventClaims.userId, uid), eq(adventClaims.day, day)))
    console.error('advent claim error:', e)
    return NextResponse.json({ error: 'Erreur, réessaie dans un instant.' }, { status: 500 })
  }

  const [profile] = await db.select({ mana: playerProfiles.mana }).from(playerProfiles).where(eq(playerProfiles.userId, uid)).limit(1)
  return NextResponse.json({ ok: true, day, rewards: await describeRewards(rewards), message, mana: profile?.mana ?? null })
}
