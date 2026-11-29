'use client'
import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Gift } from 'lucide-react'
import { useFeatures } from '@/hooks/useFeatures'
import { AdventCalendar, adventPending, type AdventState } from '@/components/game/AdventCalendar'

// Bouton du header : visible pendant le calendrier de l'avent (réglage admin `event_advent`).
// Pastille = nombre de cases à ouvrir.
export function AdventButton({ loggedIn }: { loggedIn: boolean }) {
  const { features } = useFeatures()
  const active = features.event_advent === true
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(0)

  const onChange = useCallback((s: AdventState) => setPending(adventPending(s)), [])

  useEffect(() => {
    if (!active || !loggedIn) { setPending(0); return }
    let alive = true
    const load = () => fetch('/api/advent', { cache: 'no-store' }).then(r => r.json())
      .then((s: AdventState) => { if (alive) setPending(adventPending(s)) }).catch(() => {})
    load()
    // Nouvelle case à minuit : on revérifie au retour sur l'onglet
    const onVisibility = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisibility)
    return () => { alive = false; document.removeEventListener('visibilitychange', onVisibility) }
  }, [active, loggedIn])

  if (!active) return null

  return (
    <>
      {/* Même gabarit que le bouton « Style » : pilule, icône + libellé Cinzel (libellé masqué sur mobile) */}
      <button onClick={() => setOpen(true)} aria-label="Calendrier de l'Avent"
        className="relative flex items-center gap-1 px-3 py-2 rounded-full shrink-0 transition-all hover:scale-105 active:scale-95 bg-[rgba(123,43,255,.12)] border border-[rgba(185,124,255,.28)] hover:bg-[rgba(123,43,255,.25)] hover:border-[rgba(185,124,255,.5)]">
        <Gift size={13} style={{ color: '#b97cff' }} />
        <span className="hidden sm:inline text-xs font-bold uppercase" style={{ fontFamily: 'var(--font-cinzel)', color: '#b97cff', letterSpacing: '.06em' }}>
          Avent
        </span>
        {pending > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-black flex items-center justify-center"
            style={{ background: '#b97cff', color: '#0a0612' }}>
            {pending}
          </span>
        )}
      </button>
      {open && createPortal(<AdventCalendar onClose={() => setOpen(false)} onChange={onChange} />, document.body)}
    </>
  )
}
