'use client'
import { useEffect, useLayoutEffect, useState } from 'react'
import {
  APPEARANCE_CHANNEL, APPEARANCE_EVENT, APPEARANCE_STORAGE, DEFAULT_BACKGROUND, DEFAULT_ROCKS,
  type Appearance,
} from '@/lib/appearance'

const DEFAULTS: Appearance = { background: DEFAULT_BACKGROUND, rocks: DEFAULT_ROCKS }

// useLayoutEffect côté navigateur uniquement (pas d'avertissement au rendu serveur)
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// Fond d'écran fixe + cailloux flottants, réglables dans l'admin (Params → Apparence du site).
// Le dernier réglage connu est gardé en local : pas de flash de l'ancien fond aux visites suivantes.
export function SiteBackground() {
  const [look, setLook] = useState<Appearance>(DEFAULTS)

  // Avant le premier affichage : dernier réglage connu
  useIsoLayoutEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(APPEARANCE_STORAGE) ?? 'null') as Appearance | null
      if (saved?.background) setLook(saved)
    } catch { /* stockage indisponible */ }
  }, [])

  useEffect(() => {
    let alive = true
    const load = (fresh = false) =>
      fetch(fresh ? `/api/appearance?t=${Date.now()}` : '/api/appearance', fresh ? { cache: 'no-store' } : undefined)
        .then(r => r.json())
        .then((a: Appearance) => {
          if (!alive || !a?.background) return
          setLook(a)
          try { localStorage.setItem(APPEARANCE_STORAGE, JSON.stringify(a)) } catch { /* */ }
        })
        .catch(() => {})
    load()
    // Changement fait dans l'admin : appliqué tout de suite (cet onglet et les autres)
    const onChange = () => load(true)
    window.addEventListener(APPEARANCE_EVENT, onChange)
    let bc: BroadcastChannel | null = null
    try { bc = new BroadcastChannel(APPEARANCE_CHANNEL); bc.onmessage = onChange } catch { /* */ }
    return () => { alive = false; window.removeEventListener(APPEARANCE_EVENT, onChange); bc?.close() }
  }, [])

  return (
    <>
      {/* Fond image fixe (assombri pour la lisibilité) */}
      <div
        className="fixed inset-0 z-0 pointer-events-none"
        style={{ background: `linear-gradient(rgba(3,3,8,.62),rgba(3,3,8,.62)), url("${look.background}") center/cover no-repeat` }}
      />
      {/* Rochers flottants */}
      {look.rocks && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={look.rocks}
          alt=""
          aria-hidden="true"
          className="fixed inset-0 w-full h-full object-cover z-[1] pointer-events-none animate-[rockFloat_11s_ease-in-out_infinite]"
        />
      )}
    </>
  )
}

// À appeler depuis l'admin après un changement
export function notifyAppearanceChanged() {
  window.dispatchEvent(new Event(APPEARANCE_EVENT))
  try { const bc = new BroadcastChannel(APPEARANCE_CHANNEL); bc.postMessage('changed'); bc.close() } catch { /* */ }
}
