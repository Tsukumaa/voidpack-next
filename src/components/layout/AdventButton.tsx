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
      {/* Bouton rond (gabarit du bouton Admin), plus mis en avant : dégradé plein + halo qui respire ;
          le cadeau s'agite de temps en temps quand une case attend d'être ouverte */}
      <button onClick={() => setOpen(true)} aria-label="Calendrier de l'Avent" title="Calendrier de l'Avent"
        className="advent-btn relative w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-transform hover:scale-110 active:scale-95"
        style={{ background: 'linear-gradient(135deg,#7b2bff,#c026d3)', border: '1px solid rgba(232,190,255,.55)' }}>
        <Gift size={16} className={pending > 0 ? 'advent-gift-wiggle text-white' : 'text-white'} />
        {pending > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-black flex items-center justify-center ring-2 ring-[#0a0612]"
            style={{ background: '#fff', color: '#7b2bff' }}>
            {pending}
          </span>
        )}
      </button>
      {open && createPortal(<AdventCalendar onClose={() => setOpen(false)} onChange={onChange} />, document.body)}
    </>
  )
}
