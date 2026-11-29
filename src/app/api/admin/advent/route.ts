import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { adventClaims, settings } from '@/lib/db/schema'
import { count, countDistinct, eq } from 'drizzle-orm'
import { ADVENT_CONFIG_KEY, currentAdventDay, getAdventConfig, parseAdventConfig } from '@/lib/game/advent'

async function requireAdmin() {
  const session = await auth()
  return session?.user?.isAdmin ? session : null
}

// Config du calendrier + stats d'ouverture de l'édition en cours
export async function GET() {
  if (!await requireAdmin()) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const config = await getAdventConfig()
  const [perDay, [players]] = await Promise.all([
    db.select({ day: adventClaims.day, n: count() }).from(adventClaims)
      .where(eq(adventClaims.edition, config.startDate)).groupBy(adventClaims.day),
    db.select({ n: countDistinct(adventClaims.userId) }).from(adventClaims).where(eq(adventClaims.edition, config.startDate)),
  ])
  return NextResponse.json({
    config,
    today: currentAdventDay(config),
    stats: { players: players?.n ?? 0, perDay: Object.fromEntries(perDay.map(r => [r.day, r.n])) },
  })
}

// Sauvegarde la config (assainie côté serveur)
export async function PUT(req: NextRequest) {
  if (!await requireAdmin()) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const config = parseAdventConfig(JSON.stringify(body?.config ?? {}))
  const value = JSON.stringify(config)
  await db.insert(settings).values({ key: ADVENT_CONFIG_KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
  return NextResponse.json({ ok: true, config, today: currentAdventDay(config) })
}
