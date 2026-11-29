import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { settings } from '@/lib/db/schema'
import { inArray } from 'drizzle-orm'
import { SITE_BACKGROUND_KEY, SITE_ROCKS_KEY, resolveAppearance } from '@/lib/appearance'

// Fond d'écran et cailloux du site (réglages admin). Cache CDN court comme /api/features ;
// ?t=… contourne le cache juste après un changement dans l'admin.
export async function GET(req: NextRequest) {
  const rows = await db.select().from(settings).where(inArray(settings.key, [SITE_BACKGROUND_KEY, SITE_ROCKS_KEY]))
  const get = (k: string) => rows.find(r => r.key === k)?.value ?? null
  const fresh = req.nextUrl.searchParams.has('t')
  return NextResponse.json(resolveAppearance(get(SITE_BACKGROUND_KEY), get(SITE_ROCKS_KEY)), {
    headers: { 'Cache-Control': fresh ? 'no-store' : 's-maxage=30, stale-while-revalidate=30' },
  })
}
