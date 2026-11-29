// Sauvegarde de tous les médias hébergés sur imgg.fr (base + code), avec un rapport.
// Lecture seule sur la base. Usage : node scripts/backup-imgg.mjs [.env.prod]
// Sortie : imgg-backup/<catégorie>/<nom lisible>.<ext> + imgg-backup/rapport.csv
import { createClient } from '@libsql/client'
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, rmSync } from 'fs'
import { resolve, join, extname } from 'path'

const envFile = process.argv.slice(2).find(a => !a.startsWith('--')) ?? '.env.prod'
const env = readFileSync(resolve(process.cwd(), envFile), 'utf8')
const db = createClient({
  url: env.match(/TURSO_DATABASE_URL=(.+)/)[1].trim(),
  authToken: env.match(/TURSO_AUTH_TOKEN=(.+)/)?.[1]?.trim(),
})
const OUT = resolve(process.cwd(), 'imgg-backup')
const URL_RE = /https?:\/\/(?:www\.)?imgg\.fr\/[^\s"'<>)\]\\,]+/gi

const BY_ID = process.argv.includes('--id')
// Identifiant gardé tel quel, sauf les caractères interdits dans un nom de fichier Windows
const fileSafe = s => String(s ?? '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '') || 'sans-id'

const slug = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'sans-nom'

// url → { category, name, sources[], cardId }
// Une URL utilisée par une carte actuelle (custom_cards) garde ce classement en priorité.
const found = new Map()
function add(url, category, name, source, cardId = null) {
  url = url.trim()
  const e = found.get(url)
  if (e) {
    e.sources.push(source)
    if (source.startsWith('bdd:custom_cards') && !e.sources[0].startsWith('bdd:custom_cards')) Object.assign(e, { category, name })
    e.cardId ??= cardId
    return
  }
  found.set(url, { category, name, sources: [source], cardId })
}

// 1. Base : toutes les colonnes texte de toutes les tables
const tables = (await db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_litestream%'")).rows.map(r => r.name)
for (const table of tables) {
  const cols = (await db.execute(`PRAGMA table_info("${table}")`)).rows
  const textCols = cols.filter(c => !/INT|REAL|NUM|BLOB/i.test(String(c.type))).map(c => c.name)
  if (!textCols.length) continue
  const where = textCols.map(c => `"${c}" LIKE '%imgg.fr%'`).join(' OR ')
  const rows = (await db.execute(`SELECT * FROM "${table}" WHERE ${where}`)).rows
  for (const row of rows) {
    // Instantanés JSON de cartes (boosters ouverts, métadonnées de collection) : on nomme
    // chaque image d'après la carte. Ce sont souvent d'anciennes URL d'une carte.
    if (table === 'booster_credits' || table === 'player_cards') {
      for (const col of textCols) {
        let items
        try { items = JSON.parse(row[col]) } catch { continue }
        for (const it of Array.isArray(items) ? items : [items]) {
          const url = it?.artUrl ?? it?.image_url ?? it?.imageUrl
          if (typeof url !== 'string' || !url.includes('imgg.fr')) continue
          const cardId = it.id ?? row.card_id
          add(url, `anciennes-images/${slug(it.family ?? row.family)}`, BY_ID ? fileSafe(cardId) : `${slug(it.name)}__${cardId}`,
            `bdd:${table}.${col}#${row.id ?? row.user_id}`, cardId)
        }
      }
      continue
    }
    for (const col of textCols) {
      const val = row[col]
      if (typeof val !== 'string' || !val.includes('imgg.fr')) continue
      for (const url of val.match(URL_RE) ?? []) {
        let category = table, name
        if (table === 'custom_cards') {
          category = `cartes/${slug(row.family)}`
          name = `${slug(row.name)}__${row.rarity}__${row.id}`
        } else if (table === 'raids') {
          category = 'raids'
          name = `raid-${row.id}-${slug(row.title)}-${col === 'boss_image_url' ? 'boss' : slug(col)}`
        } else if (table === 'settings') {
          category = 'parametres'
          name = slug(row.key)
        } else if (table === 'families') {
          category = 'familles'
          name = `${slug(row.key ?? row.label)}-${slug(col)}`
        } else if (table === 'player_profiles') {
          category = 'profils'
          name = `${slug(row.username)}-${slug(col)}`
        } else {
          const pk = row.id ?? row.key ?? row.user_id ?? ''
          name = `${slug(col)}-${slug(pk)}`
        }
        // --id : fichier nommé par l'identifiant de la ligne (id de carte, clé de paramètre…)
        if (BY_ID) {
          const pk = row.id ?? row.key ?? row.user_id ?? ''
          name = fileSafe(`${pk}${/^(image_url|value)$/.test(col) ? '' : `-${col}`}`)
        }
        add(url, category, name, `bdd:${table}.${col}${row.id != null ? `#${row.id}` : row.key ? `#${row.key}` : ''}`,
          table === 'custom_cards' ? row.id : null)
      }
    }
  }
}

// 2. Code : liens imgg.fr écrits en dur (musiques, assets…)
function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) walk(p)
    else if (/\.(tsx?|jsx?|mjs|css|json)$/.test(f)) {
      const txt = readFileSync(p, 'utf8')
      for (const url of txt.match(URL_RE) ?? []) {
        if (url.includes('xxxx')) continue // exemples dans les placeholders
        add(url, 'code', slug(f.replace(/\.[^.]+$/, '')), `code:${p.replace(process.cwd() + '\\', '').replace(/\\/g, '/')}`)
      }
    }
  }
}
walk(resolve(process.cwd(), 'src'))

// --cartes : uniquement les images des cartes (custom_cards)
if (process.argv.includes('--cartes')) {
  for (const [url, info] of found) if (!info.category.startsWith('cartes/')) found.delete(url)
}

console.log(`${found.size} lien(s) imgg.fr trouvé(s). Téléchargement…`)

// 3. Téléchargement + vérification
const EXT_BY_TYPE = {
  'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/avif': '.avif',
  'image/svg+xml': '.svg', 'video/mp4': '.mp4', 'video/webm': '.webm', 'audio/mpeg': '.mp3', 'audio/ogg': '.ogg',
}
const usedPaths = new Set()
const results = []

async function check(url, info) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 30_000)
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': 'voidpack-backup/1.0' } })
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    if (!res.ok) return { ok: false, status: res.status, type, error: `HTTP ${res.status}` }
    const buf = Buffer.from(await res.arrayBuffer())
    if (!buf.length) return { ok: false, status: res.status, type, error: 'fichier vide' }
    if (!/^(image|video|audio)\//.test(type)) return { ok: false, status: res.status, type, error: `pas un média (${type || 'type inconnu'})` }
    const urlExt = extname(new URL(url).pathname).toLowerCase()
    const ext = EXT_BY_TYPE[type] ?? (urlExt || '.bin')
    mkdirSync(join(OUT, info.category), { recursive: true })
    let rel = `${info.category}/${info.name}${ext}`
    for (let n = 2; usedPaths.has(rel); n++) rel = `${info.category}/${info.name}-${n}${ext}`
    usedPaths.add(rel)
    writeFileSync(join(OUT, rel), buf)
    return { ok: true, status: res.status, type, size: buf.length, file: rel }
  } catch (e) {
    return { ok: false, status: 0, error: e.name === 'AbortError' ? 'délai dépassé (30 s)' : String(e.message ?? e) }
  } finally { clearTimeout(timer) }
}

const entries = [...found.entries()]
let i = 0
async function worker() {
  while (i < entries.length) {
    const [url, info] = entries[i++]
    let r = await check(url, info)
    // Une seconde tentative pour écarter les erreurs passagères
    if (!r.ok && r.status !== 404) r = await check(url, info)
    results.push({ url, ...info, ...r })
    process.stdout.write(r.ok ? '.' : 'x')
  }
}
// Vide le dossier sans le supprimer (il peut être ouvert dans l'explorateur ou Excel)
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) {
  try { rmSync(join(OUT, f), { recursive: true, force: true }) }
  catch { console.warn(`⚠ ${f} est ouvert ailleurs, non supprimé (ferme-le puis relance)`) }
}
await Promise.all(Array.from({ length: 6 }, worker))
console.log()

// 4. Rapport
results.sort((a, b) => Number(a.ok) - Number(b.ok) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name))
const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`
const csv = ['etat;categorie;nom;fichier;url;erreur;type;taille_octets;utilise_par',
  ...results.map(r => [r.ok ? 'OK' : 'KO', r.category, r.name, r.file ?? '', r.url, r.error ?? '', r.type ?? '', r.size ?? '', r.sources.join(' | ')].map(esc).join(';'))]
writeFileSync(join(OUT, 'rapport.csv'), '﻿' + csv.join('\n'))

// Médias actuellement utilisés (hors anciennes images) et cassés, avec une éventuelle
// ancienne image encore en ligne pour la même carte (récupérée dans anciennes-images/)
const current = results.filter(r => !r.category.startsWith('anciennes-images'))
const broken = current.filter(r => !r.ok)
const oldOk = results.filter(r => r.ok && r.category.startsWith('anciennes-images') && r.cardId)
const fixRows = broken.map(r => {
  const alt = r.cardId ? oldOk.find(o => o.cardId === r.cardId) : null
  return [r.category, r.name, r.url, r.error, alt?.file ?? '', r.sources.join(' | ')]
})
writeFileSync(join(OUT, 'a-remplacer.csv'), '﻿' + ['categorie;nom;url_cassee;erreur;ancienne_image_dispo;utilise_par',
  ...fixRows.map(row => row.map(esc).join(';'))].join('\n'))

// cartes.csv : toutes les cartes, avec le vrai nom de la famille, triées par famille / rareté / nom
const famLabels = Object.fromEntries((await db.execute('SELECT key, label FROM families')).rows.map(r => [r.key, r.label]))
const byUrl = new Map(results.map(r => [r.url, r]))
const RARITY_ORDER = { promo: 0, void: 1, legendary: 2, epic: 3, rare: 4, common: 5 }
const cardRows = (await db.execute('SELECT id, name, family, rarity, image_url FROM custom_cards')).rows
  .map(c => {
    const r = byUrl.get(String(c.image_url ?? '').trim())
    const etat = !c.image_url ? 'SANS IMAGE' : !String(c.image_url).includes('imgg.fr') ? 'AUTRE HÉBERGEUR' : r?.ok ? 'OK' : 'KO'
    return { famille: famLabels[c.family] ?? c.family, ...c, etat, fichier: r?.file ?? '', erreur: r?.error ?? '' }
  })
  .sort((a, b) => String(a.famille).localeCompare(String(b.famille)) || (RARITY_ORDER[a.rarity] ?? 9) - (RARITY_ORDER[b.rarity] ?? 9) || String(a.name).localeCompare(String(b.name)))
writeFileSync(join(OUT, 'cartes.csv'), '﻿' + ['famille;carte;rarete;etat;fichier_sauvegarde;url;erreur;id',
  ...cardRows.map(c => [c.famille, c.name, c.rarity, c.etat, c.fichier, c.image_url, c.erreur, c.id].map(esc).join(';'))].join('\n'))
const famStats = {}
for (const c of cardRows) { const s = famStats[c.famille] ??= { total: 0, OK: 0, KO: 0, autre: 0 }; s.total++; c.etat === 'OK' ? s.OK++ : c.etat === 'KO' ? s.KO++ : s.autre++ }
console.table(famStats)

const count = arr => `${arr.filter(r => r.ok).length} OK / ${arr.filter(r => !r.ok).length} KO`
console.log(`Médias utilisés actuellement : ${count(current)}`)
console.log(`Anciennes images (boosters ouverts, collections) : ${count(results.filter(r => r.category.startsWith('anciennes-images')))}`)
const recoverable = fixRows.filter(r => r[4]).length
console.log(`Cassés récupérables via une ancienne image : ${recoverable} / ${broken.length}`)
db.close()
