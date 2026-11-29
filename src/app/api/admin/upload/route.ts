// À placer dans : src/app/api/admin/upload/route.ts
//
// Reçoit une image (multipart/form-data, champ "file"), l'envoie sur Cloudflare R2
// et renvoie son URL publique : { url: "https://.../cards/abc123.png" }
//
// Variables d'environnement à définir (Netlify + .env.local) :
//   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_PUBLIC_URL

import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'
import { auth } from '@/lib/auth'

export const runtime = 'nodejs'

// Les fonctions Netlify limitent la taille d'une requête (~6 Mo) : on reste en dessous.
const MAX_SIZE = 4 * 1024 * 1024

const EXT_BY_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

const s3 = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
  },
  // Évite des en-têtes de checksum que R2 n'accepte pas toujours avec les SDK récents
  requestChecksumCalculation: 'WHEN_REQUIRED',
})

export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session?.user?.isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  if (!process.env.R2_BUCKET_NAME || !process.env.R2_PUBLIC_URL) {
    return NextResponse.json({ error: 'Stockage R2 non configuré (variables manquantes)' }, { status: 500 })
  }

  let file: FormDataEntryValue | null
  let folder = 'cards'
  try {
    const form = await req.formData()
    file = form.get('file')
    // Dossier de destination (facultatif) : cartes par défaut, ou images du site (fond, cailloux…)
    if (form.get('folder') === 'site') folder = 'site'
  } catch {
    return NextResponse.json({ error: 'Requête invalide' }, { status: 400 })
  }

  if (!(file instanceof File)) return NextResponse.json({ error: 'Aucun fichier reçu' }, { status: 400 })

  const ext = EXT_BY_TYPE[file.type]
  if (!ext) return NextResponse.json({ error: 'Format non supporté (PNG, JPG, WebP ou GIF)' }, { status: 400 })
  if (file.size > MAX_SIZE) return NextResponse.json({ error: 'Image trop lourde (4 Mo maximum)' }, { status: 413 })

  const key = `${folder}/${randomUUID().replace(/-/g, '').slice(0, 12)}.${ext}`

  try {
    await s3.send(new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: key,
      Body: Buffer.from(await file.arrayBuffer()),
      ContentType: file.type,
      CacheControl: 'public, max-age=31536000, immutable',
    }))
  } catch (e) {
    console.error('Upload R2 échoué :', e)
    return NextResponse.json({ error: "Échec de l'envoi vers le stockage" }, { status: 502 })
  }

  const base = process.env.R2_PUBLIC_URL.replace(/\/$/, '')
  return NextResponse.json({ url: `${base}/${key}` })
}
