import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { playerPityState } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'

// Lecture seule : progression du pity du joueur (affichée dans la bulle « ? » de la collection).
// Les compteurs ne sont modifiés QUE par le serveur, à l'ouverture d'un booster
// (/api/booster/open). L'ancienne route POST, qui les mettait à jour à partir de cartes
// envoyées par le navigateur, a été supprimée : elle permettait de gonfler son compteur.
export async function GET() {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json(null, { status: 401 })

  const pity = await db.query.playerPityState.findFirst({
    where: eq(playerPityState.userId, session.user.id),
  })

  return NextResponse.json({
    packsSinceLegendary: pity?.packsSinceLegendary ?? 0,
    packsSinceVoid:      pity?.packsSinceVoid ?? 0,
  })
}
