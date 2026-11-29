'use client'
import { useCallback, useEffect, useState } from 'react'
import { Upload, RotateCcw, EyeOff, Eye } from 'lucide-react'
import {
  DEFAULT_BACKGROUND, DEFAULT_ROCKS, ROCKS_HIDDEN, SITE_BACKGROUND_KEY, SITE_ROCKS_KEY,
} from '@/lib/appearance'
import { notifyAppearanceChanged } from '@/components/layout/SiteBackground'

// Section « Apparence du site » (onglet Params) : fond d'écran et cailloux flottants,
// importés vers le stockage R2 (route d'upload admin) ou collés en lien. Effet immédiat, sans push.

const inputCls = 'w-full px-3 py-2 rounded-xl text-sm focus:outline-none text-white placeholder:text-white/30 bg-white/[0.05] border border-white/[0.1] focus:border-[#7b2bff]/60'
const btnCls = 'shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-white/10 bg-white/[0.04] text-white/80 hover:bg-white/[0.08] transition-colors disabled:opacity-50'
const primaryBtnCls = 'px-4 py-2 rounded-xl text-sm font-bold transition-opacity hover:opacity-90 text-white bg-gradient-to-r from-[#7b2bff] to-[#4a1fa8] disabled:opacity-50'

async function saveSetting(key: string, value: string) {
  const res = await fetch('/api/admin/db', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'upsert', table: 'settings', data: { key, value }, eq: { col: 'key', val: key, onConflict: 'key' } }),
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok || j.error) throw new Error(j.error ?? 'Erreur de sauvegarde')
}

async function uploadSiteImage(file: File): Promise<string> {
  const fd = new FormData()
  fd.append('file', file)
  fd.append('folder', 'site')
  const res = await fetch('/api/admin/upload', { method: 'POST', body: fd })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j.error ?? 'Échec de l’import')
  return j.url as string
}

function ImageSetting({ title, desc, settingKey, defaultUrl, value, onSaved, onMsg, hideable, previewBg }: {
  title: string
  desc: string
  settingKey: string
  defaultUrl: string
  value: string           // valeur en base ('' = défaut, 'none' = masqué)
  onSaved: () => void
  onMsg: (msg: string, ok?: boolean) => void
  hideable?: boolean
  previewBg?: string      // fond de l'aperçu (cailloux : on les voit sur le fond du site)
}) {
  const [url, setUrl] = useState(value === ROCKS_HIDDEN ? '' : value)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setUrl(value === ROCKS_HIDDEN ? '' : value) }, [value])

  const hidden = hideable && value === ROCKS_HIDDEN
  const shown = url.trim() || defaultUrl
  const dirty = (url.trim() || '') !== (value === ROCKS_HIDDEN ? '' : value)

  async function save(next: string, msg: string) {
    setBusy(true)
    try {
      await saveSetting(settingKey, next)
      notifyAppearanceChanged()
      onMsg(msg)
      onSaved()
    } catch (e) {
      onMsg(e instanceof Error ? e.message : 'Erreur', false)
    } finally { setBusy(false) }
  }

  async function onFile(file: File) {
    setBusy(true)
    try {
      const uploaded = await uploadSiteImage(file)
      setUrl(uploaded)
      setBusy(false)
      await save(uploaded, `✅ ${title} mis à jour`)
    } catch (e) {
      onMsg(e instanceof Error ? e.message : 'Erreur pendant l’import', false)
      setBusy(false)
    }
  }

  return (
    <div className="grid sm:grid-cols-[180px_1fr] gap-4 p-4 rounded-2xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
      {/* Aperçu */}
      <div className="relative rounded-xl overflow-hidden border border-white/10 aspect-video"
        style={{ background: previewBg ? `url("${previewBg}") center/cover` : '#06010e' }}>
        {hidden ? (
          <div className="absolute inset-0 flex items-center justify-center text-[11px] text-white/40 bg-black/40">Masqués</div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt="" className="absolute inset-0 w-full h-full object-cover" />
        )}
      </div>

      <div className="space-y-2.5 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-bold text-white">{title}</p>
          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-white/5 text-white/40">
            {hidden ? 'Masqués' : value ? 'Personnalisé' : 'Par défaut'}
          </span>
        </div>
        <p className="text-xs text-white/40">{desc}</p>

        <div className="flex gap-2">
          <input value={url} onChange={e => setUrl(e.target.value)} placeholder={`Par défaut : ${defaultUrl}`} className={inputCls} />
          <label className={`${btnCls} cursor-pointer ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
            <Upload size={12} /> {busy ? 'Envoi…' : 'Importer'}
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} />
          </label>
        </div>

        <div className="flex gap-2 flex-wrap">
          {dirty && (
            <button disabled={busy} onClick={() => save(url.trim(), `✅ ${title} mis à jour`)} className={primaryBtnCls}>
              Appliquer le lien
            </button>
          )}
          {(value && value !== ROCKS_HIDDEN) && (
            <button disabled={busy} onClick={() => { setUrl(''); save('', `↩ ${title} remis par défaut`) }} className={btnCls}>
              <RotateCcw size={12} /> Remettre par défaut
            </button>
          )}
          {hideable && (
            <button disabled={busy} onClick={() => save(hidden ? (url.trim() || '') : ROCKS_HIDDEN, hidden ? `👁 ${title} affichés` : `🙈 ${title} masqués`)} className={btnCls}>
              {hidden ? <><Eye size={12} /> Afficher</> : <><EyeOff size={12} /> Masquer</>}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export function AppearanceAdmin({ onMsg }: { onMsg: (msg: string, ok?: boolean) => void }) {
  const [values, setValues] = useState<{ bg: string; rocks: string } | null>(null)

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/db', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'select', table: 'settings', data: { order: 'key' } }),
    })
    const rows: { key: string; value: string }[] = (await res.json().catch(() => ({}))).data ?? []
    setValues({
      bg:    rows.find(r => r.key === SITE_BACKGROUND_KEY)?.value ?? '',
      rocks: rows.find(r => r.key === SITE_ROCKS_KEY)?.value ?? '',
    })
  }, [])

  useEffect(() => { load() }, [load])

  return (
    <div>
      <h3 className="text-sm font-bold text-white mb-1">Apparence du site</h3>
      <p className="text-xs mb-4 text-white/40">
        Change le fond et les cailloux sans redéployer : importe une image (PNG, JPG, WebP ou GIF, 4 Mo max) ou colle un lien.
        C&apos;est appliqué tout de suite, et chez les joueurs en moins d&apos;une minute.
      </p>
      {!values ? <p className="text-sm text-white/25">Chargement…</p> : (
        <div className="space-y-3">
          <ImageSetting title="Fond du site" settingKey={SITE_BACKGROUND_KEY} defaultUrl={DEFAULT_BACKGROUND}
            desc="Image plein écran derrière tout le site (assombrie automatiquement pour la lisibilité)."
            value={values.bg} onSaved={load} onMsg={onMsg} />
          <ImageSetting title="Cailloux" settingKey={SITE_ROCKS_KEY} defaultUrl={DEFAULT_ROCKS} hideable
            desc="Calque flottant posé sur le fond (PNG transparent conseillé), avec la même animation de flottement."
            value={values.rocks} onSaved={load} onMsg={onMsg}
            previewBg={values.bg || DEFAULT_BACKGROUND} />
        </div>
      )}
    </div>
  )
}
