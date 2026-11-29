import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { boosterCredits, playerPityState } from '@/lib/db/schema'
import { eq, and, isNull, sql } from 'drizzle-orm'
import { checkFeature } from '@/lib/features'
import { getCachedActiveFamilies, getCachedAllCards, getHiddenCardIds } from '@/lib/cache/cards-cache'
import { rollBooster } from '@/lib/game/booster-roll'

export async function POST(req: NextRequest) {
  const blocked = await checkFeature('feature_pack_opening')
  if (blocked) return blocked
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const uid = session.user.id
  const { booster_type = 'void', count = 5, creditId } = await req.json()

  // Si un creditId est fourni, vérifier le crédit et retourner les cartes déjà rollées si disponibles
  if (creditId != null) {
    const credit = await db.query.boosterCredits.findFirst({
      where: and(eq(boosterCredits.id, Number(creditId)), eq(boosterCredits.userId, uid)),
    })

    if (!credit) return NextResponse.json({ error: 'Crédit introuvable.' }, { status: 404 })

    // Déjà ouvert → retourner les mêmes cartes (idempotent)
    if (credit.openedCards) {
      return NextResponse.json({ cards: JSON.parse(credit.openedCards) })
    }

    if (credit.claimed) {
      return NextResponse.json({ error: 'Ce booster a déjà été réclamé.' }, { status: 400 })
    }
  }

  // Construire le pool (depuis le cache)
  const [activeFamilies, cachedCards, hidden] = await Promise.all([getCachedActiveFamilies(), getCachedAllCards(), getHiddenCardIds()])
  // Cartes masquées par l'admin (liste lue en direct, effet immédiat) et cartes exclusives
  // (promo de raid…) : jamais tirées
  const allCards = cachedCards.filter(c => !hidden.has(c.id) && !c.exclusive)

  const pool = booster_type === 'void'
    ? allCards.filter(c => activeFamilies.includes(c.family) || c.family === 'global')
    : activeFamilies.includes(booster_type)
      ? allCards.filter(c => c.family === booster_type)
      : []

  if (!pool.length) {
    const rarities = ['common', 'rare', 'epic', 'legendary']
    return NextResponse.json({
      cards: Array.from({ length: count }, (_, i) => ({
        id: `placeholder-${i}`,
        name: `Carte mystère ${i + 1}`,
        rarity: rarities[Math.floor(Math.random() * rarities.length)],
        family: booster_type,
        artUrl: null,
      }))
    })
  }

  // Tirage (taux, Rare+ garantie, pity) : voir src/lib/game/booster-roll.ts
  const pity = await db.query.playerPityState.findFirst({ where: eq(playerPityState.userId, uid) })
  const { cards: picked, gotLegendary: gotLeg, gotVoid } = rollBooster(pool, count, {
    sinceLegendary: pity?.packsSinceLegendary ?? 0,
    sinceVoid:      pity?.packsSinceVoid ?? 0,
  })

  const cards = picked.map(c => ({
    id: c.id, name: c.name, rarity: c.rarity, family: c.family,
    artUrl: c.imageUrl ?? null, description: c.description ?? null,
    artist: c.artist ?? null, artistUrl: c.artistUrl ?? null,
  }))

  // Verrouiller les cartes dans le crédit pour éviter le re-roll au refresh.
  // Conditionnel : si une autre requête (double clic, 2 onglets) a déjà tiré ce booster,
  // on renvoie ses cartes et on ne compte pas le pity deux fois.
  if (creditId != null) {
    const locked = await db.update(boosterCredits)
      .set({ openedCards: JSON.stringify(cards) })
      .where(and(eq(boosterCredits.id, Number(creditId)), eq(boosterCredits.userId, uid), isNull(boosterCredits.openedCards)))
      .returning({ id: boosterCredits.id })
    if (!locked.length) {
      const credit = await db.query.boosterCredits.findFirst({ where: eq(boosterCredits.id, Number(creditId)) })
      return NextResponse.json({ cards: credit?.openedCards ? JSON.parse(credit.openedCards) : cards })
    }
  }

  // Mise à jour du pity (une fois par booster tiré)
  const nowIso  = new Date().toISOString()
  await db.insert(playerPityState)
    .values({
      userId: uid,
      packsSinceLegendary: gotLeg ? 0 : 1,
      packsSinceVoid:      gotVoid ? 0 : 1,
      totalPacksOpened:    1,
      lastLegendaryAt:     gotLeg ? nowIso : null,
      lastVoidAt:          gotVoid ? nowIso : null,
    })
    .onConflictDoUpdate({
      target: playerPityState.userId,
      set: {
        packsSinceLegendary: gotLeg ? 0 : sql`${playerPityState.packsSinceLegendary} + 1`,
        packsSinceVoid:      gotVoid ? 0 : sql`${playerPityState.packsSinceVoid} + 1`,
        totalPacksOpened:    sql`${playerPityState.totalPacksOpened} + 1`,
        ...(gotLeg  ? { lastLegendaryAt: nowIso } : {}),
        ...(gotVoid ? { lastVoidAt: nowIso } : {}),
        updatedAt: nowIso,
      },
    })
    .catch(e => console.error('pity update error:', e)) // ne bloque jamais l'ouverture

  return NextResponse.json({ cards })
}
