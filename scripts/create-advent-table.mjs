// Crée la table du calendrier de l'avent. Idempotent (IF NOT EXISTS).
// Usage : node scripts/create-advent-table.mjs [.env.local|.env.prod]
import { createClient } from '@libsql/client'
import { readFileSync } from 'fs'
import { resolve } from 'path'

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS advent_claims (
    edition    TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    day        INTEGER NOT NULL,
    rewards    TEXT NOT NULL DEFAULT '[]',
    claimed_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (edition, user_id, day)
  )`,
]

async function migrate(envFile) {
  const env = readFileSync(resolve(process.cwd(), envFile), 'utf8')
  const url   = env.match(/TURSO_DATABASE_URL=(.+)/)?.[1]?.trim()
  const token = env.match(/TURSO_AUTH_TOKEN=(.+)/)?.[1]?.trim()
  if (!url) { console.error(`Missing TURSO_DATABASE_URL in ${envFile}`); return }
  const db = createClient({ url, authToken: token })
  for (const sql of STATEMENTS) await db.execute(sql)
  console.log(`${envFile}: table advent_claims OK`)
  db.close()
}

const files = process.argv.slice(2)
for (const f of files.length ? files : ['.env.local']) await migrate(f)
