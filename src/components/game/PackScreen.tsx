'use client'

import { useState, useCallback, useEffect, useRef, useMemo } from 'react'
import { signIn } from 'next-auth/react'
import { Link as LinkIcon, Coins, ChevronLeft, ChevronRight, Gift, X } from 'lucide-react'
import Image from 'next/image'
import { useGameStore } from '@/store/game'
import { useBoosterCredits } from '@/hooks/useBoosterCredits'
import { cn } from '@/lib/utils'
import { BoosterOpening } from './BoosterOpening'
import { trackMissions } from '@/lib/game/mission-tracker'
import type { BoosterCredit } from '@/types/player'

interface CardResult {
  id: string
  name: string
  rarity: string
  family?: string
  artUrl?: string
}

function groupCredits(credits: BoosterCredit[]) {
  const map: Record<string, BoosterCredit[]> = {}
  const order: string[] = []

  for (const c of credits) {
    const t = c.booster_type ?? 'void'
    if (!map[t]) {
      map[t] = []
      order.push(t)
    }
    map[t].push(c)
  }

  return { map, order }
}

export function PackScreen() {
  const { user } = useGameStore(s => ({ user: s.user }))
  const { pendingCredits, loadCredits, removePendingCredit } = useBoosterCredits()

  const [loading, setLoading] = useState(false)
  const [openedCards, setOpenedCards] = useState<CardResult[] | null>(null)
  const [openedCreditId, setOpenedCreditId] = useState<string | null>(null)
  const [openSeq, setOpenSeq] = useState(0)
  const [openedType, setOpenedType] = useState<string>('void')
  const [openedImageUrl, setOpenedImageUrl] = useState<string>('/assets/back.png')
  const [boosterImages, setBoosterImages] = useState<Record<string, string>>({})
  // Le carrousel mémorise le TYPE sélectionné, pas sa position : l'ordre des types
  // dépend du plus ancien crédit de chacun et change quand on ouvre un booster.
  const [selectedType, setSelectedType] = useState<string | null>(null)
  const lastIdx = useRef(0)

  // ── Don de pack ────────────────────────────────────────────────────────────
  const [giftOpen, setGiftOpen] = useState(false)
  const [friends, setFriends] = useState<{ userId: string; username?: string; avatarUrl?: string }[]>([])
  const [giftUsed, setGiftUsed] = useState(0)
  const [gifting, setGifting] = useState<string | null>(null) // friendId en cours

  const touchStartX = useRef<number | null>(null)

  const { map: groups, order: types } = useMemo(
    () => groupCredits(pendingCredits),
    [pendingCredits]
  )

  // Type sélectionné toujours disponible → on reste dessus ; sinon (plus de crédits
  // de ce type) on garde la même position, bornée à la liste
  const foundIdx = selectedType ? types.indexOf(selectedType) : -1
  const safeIdx = foundIdx >= 0 ? foundIdx : Math.min(lastIdx.current, Math.max(0, types.length - 1))
  lastIdx.current = safeIdx
  const setCarouselIdx = (next: number | ((i: number) => number)) => {
    const i = typeof next === 'function' ? next(safeIdx) : next
    setSelectedType(types[Math.max(0, Math.min(i, types.length - 1))] ?? null)
  }
  const activeType = types[safeIdx] ?? null
  const activeCredits = activeType ? (groups[activeType] ?? []) : []

  const DAILY_GIFT_QUOTA = 10

  const openGiftModal = useCallback(async () => {
    setGiftOpen(true)
    const [fr, qt] = await Promise.all([
      fetch('/api/social/friends').then(r => r.json()).catch(() => []),
      fetch('/api/booster/gift').then(r => r.json()).catch(() => ({ used: 0 })),
    ])
    setFriends(Array.isArray(fr) ? fr : [])
    setGiftUsed(qt?.used ?? 0)
  }, [])

  const handleGift = useCallback(async (friendId: string) => {
    const credit = activeCredits[0]
    if (!credit || gifting) return
    setGifting(friendId)
    try {
      const res = await fetch('/api/booster/gift', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ friendId, boosterType: activeType, creditId: credit.id }),
      })
      if (!res.ok) {
        const { error } = await res.json()
        alert(error ?? 'Erreur')
        return
      }
      removePendingCredit(Number(credit.id))
      setGiftUsed(u => u + 1)
      setGiftOpen(false)
    } finally {
      setGifting(null)
    }
  }, [activeCredits, activeType, gifting, removePendingCredit])
  const activeCount = activeCredits.length
  const hasCredits = pendingCredits.length > 0

  // Forcer un refresh à l'ouverture de la page pack
  useEffect(() => { loadCredits(true) }, []) // eslint-disable-line

  // Si un crédit a déjà été ouvert (openedCards stocké) mais pas encore réclamé → rouvrir automatiquement
  useEffect(() => {
    if (openedCards) return // déjà en cours d'affichage
    const alreadyOpened = pendingCredits.find(c => c.opened_cards && c.opened_cards.length > 0)
    if (!alreadyOpened) return
    setOpenedCards(alreadyOpened.opened_cards as CardResult[])
    setOpenedCreditId(String(alreadyOpened.id))
    setOpenedType(alreadyOpened.booster_type)
    setOpenSeq(n => n + 1)
  }, [pendingCredits]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!types.length) return

    fetch('/api/settings')
      .then(r => r.json())
      .then((data: Record<string, string>) => {
        const map: Record<string, string> = {}
        for (const type of types) {
          const key = `booster_image_${type}`
          if (data[key]) map[type] = data[key]
        }
        setBoosterImages(map)
      })
  }, [types.join(',')])

  const activeTypeRef = useRef(activeType)
  const activeCreditsRef = useRef(activeCredits)

  useEffect(() => {
    activeTypeRef.current = activeType
  }, [activeType])

  useEffect(() => {
    activeCreditsRef.current = activeCredits
  }, [activeCredits])

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX
  }

  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return

    const dx = e.changedTouches[0].clientX - touchStartX.current

    if (Math.abs(dx) > 40) {
      if (dx < 0) setCarouselIdx(i => Math.min(i + 1, types.length - 1))
      else setCarouselIdx(i => Math.max(i - 1, 0))
    }

    touchStartX.current = null
  }

  const handleOpen = useCallback(async (excludeCreditId?: string) => {
    const type = activeTypeRef.current
    const credits = activeCreditsRef.current.filter(
      c => !excludeCreditId || String(c.id) !== excludeCreditId
    )

    if (loading || !user || !type || !credits.length) return

    const credit = credits[0]
    setLoading(true)

    try {
      const res = await fetch('/api/booster/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ booster_type: type, count: 5, creditId: credit.id }),
      })

      if (!res.ok) throw new Error('open error')

      const { cards } = await res.json()

      setOpenedType(type)
      setOpenedImageUrl(boosterImages[type] || '/assets/back.png')
      setOpenedCards(cards as CardResult[])
      setOpenedCreditId(String(credit.id))
      setOpenSeq(n => n + 1)

      if (user) {
        const events: { missionId: string; count?: number }[] = [
          { missionId: 'open_1_pack',  count: 1 },
          { missionId: 'open_3_packs', count: 1 },
          { missionId: 'open_5_packs', count: 1 },
        ]
        if (type === 'void') events.push({ missionId: 'open_void_pack', count: 1 })
        trackMissions(user.id, events)
      }
    } catch (e) {
      console.error(e)
      loadCredits()
    } finally {
      setLoading(false)
    }
  }, [loading, user, loadCredits, boosterImages])

  const imgFor = (type: string) => boosterImages[type] || '/assets/back.png'

  return (
    <>
      {openedCards && (
        <BoosterOpening
          key={openSeq}
          cards={openedCards}
          boosterImageUrl={openedImageUrl}
          boosterType={openedType}
          creditId={openedCreditId}
          onOpenAnother={() => { removePendingCredit(Number(openedCreditId)); handleOpen(openedCreditId ?? undefined) }}
          canOpenAnother={hasCredits}
          onCancel={() => { setOpenedCards(null); setOpenedCreditId(null); loadCredits() }}
          onClose={() => {
            // Le booster vient d'être réclamé : on le retire tout de suite de la liste locale
            // (sinon il reste dans le carrousel tant que le cache de 15 s n'a pas expiré)
            if (openedCreditId) removePendingCredit(Number(openedCreditId))
            setOpenedCards(null); setOpenedCreditId(null); loadCredits(true)
          }}
        />
      )}

      {/* WRAPPER RESPONSIVE CLEAN */}
      <div
        className="
          relative
          flex
          flex-col
          items-center
          justify-center
          w-full
          min-h-[calc(100dvh_-_var(--header-h,120px)_-_12rem)]
          px-4
          py-6
          overflow-hidden
        "
      >
        {hasCredits ? (
          <>
          <div
            className="flex flex-col items-center gap-4 w-full"
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
          >
            <div className="relative flex items-center justify-center w-full">

              {/* LEFT */}
              {types.length > 1 && safeIdx > 0 && (
                <button
                  onClick={() => setCarouselIdx(i => i - 1)}
                  className="absolute left-1 sm:left-3 w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-all hover:scale-110 active:scale-95"
                  style={{ background: 'rgba(123,43,255,0.35)', border: '1px solid rgba(180,130,255,0.55)' }}
                >
                  <ChevronLeft size={22} className="text-white" strokeWidth={2} />
                </button>
              )}

              {/* PACK */}
              <button
                onClick={() => handleOpen()}
                disabled={loading}
                className={cn(
                  'relative flex flex-col items-center',
                  loading && 'opacity-60 pointer-events-none'
                )}
              >
                <div
                  className="
                    w-[65vw]
                    max-w-[280px]
                    min-w-[160px]
                    sm:w-[240px]
                    md:w-auto
                    md:max-w-none
                    md:min-w-0
                  "
                  style={{
                    filter:
                      'drop-shadow(0 0 25px rgba(123,43,255,.45))',
                    animation: 'boosterFloat 3s ease-in-out infinite',
                  }}
                >
                  {/* PC : la hauteur du booster suit l'écran (≈ 190 px réservés au nom, points, boutons…)
                      pour que la page tienne sans défilement ; 300 px de large maximum comme avant */}
                  <img
                    src={imgFor(activeType)}
                    alt={activeType ?? 'pack'}
                    className="w-full h-auto md:w-auto md:max-w-[300px] md:object-contain md:h-[min(430px,calc(100dvh_-_var(--header-h,120px)_-_12rem_-_190px))]"
                    draggable={false}
                  />
                </div>

                <div className="absolute -top-2 -right-2 z-40 min-w-7 h-7 px-2 rounded-full bg-[#7b2bff] text-xs font-bold flex items-center justify-center ring-2 ring-black/30"
                  style={{ boxShadow: '0 2px 12px rgba(123,43,255,0.7)' }}>
                  ×{activeCount}
                </div>

                <div className="mt-3 flex items-center h-5">
                  {loading ? (
                    <div className="w-4 h-4 border-2 border-[#7b2bff]/30 border-t-[#7b2bff] rounded-full animate-spin" />
                  ) : (
                    <span className="text-white/60 text-xs sm:text-sm font-semibold capitalize">
                      {activeType === 'void'
                        ? 'VOID Pack'
                        : `${activeType} Pack`}
                    </span>
                  )}
                </div>
              </button>

              {/* RIGHT */}
              {types.length > 1 && safeIdx < types.length - 1 && (
                <button
                  onClick={() => setCarouselIdx(i => i + 1)}
                  className="absolute right-1 sm:right-3 w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-all hover:scale-110 active:scale-95"
                  style={{ background: 'rgba(123,43,255,0.35)', border: '1px solid rgba(180,130,255,0.55)' }}
                >
                  <ChevronRight size={22} className="text-white" strokeWidth={2} />
                </button>
              )}
            </div>

            {/* DOTS */}
            {types.length > 1 && (
              <div className="flex gap-2">
                {types.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setCarouselIdx(i)}
                    className="h-2 rounded-full transition-all"
                    style={{
                      width: i === safeIdx ? 18 : 6,
                      background:
                        i === safeIdx
                          ? '#7b2bff'
                          : 'rgba(255,255,255,0.2)',
                    }}
                  />
                ))}
              </div>
            )}

            {/* Bouton offrir */}
            <button
              onClick={openGiftModal}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all hover:scale-105 active:scale-95"
              style={{ background: 'rgba(123,43,255,0.18)', border: '1px solid rgba(180,130,255,0.35)', color: 'rgba(200,160,255,0.85)' }}
            >
              <Gift size={13} /> Offrir à un ami
            </button>

            <p className="text-[#4a9e6a] text-xs">
              {pendingCredits.length} booster
              {pendingCredits.length > 1 ? 's' : ''} disponible
            </p>
          </div>

          {/* ── Modal don ── */}
          {giftOpen && (
            <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)' }}>
              <div className="relative w-full max-w-sm rounded-2xl p-5 flex flex-col gap-4" style={{ background: 'rgba(14,8,24,0.98)', border: '1px solid rgba(180,130,255,0.25)', boxShadow: '0 0 60px rgba(123,43,255,0.25)' }}>
                <button onClick={() => setGiftOpen(false)} className="absolute top-3 right-3 text-white/40 hover:text-white/80 transition-colors">
                  <X size={18} />
                </button>

                <div>
                  <p className="text-white font-bold text-sm">Offrir un {activeType === 'void' ? 'VOID Pack' : `${activeType} Pack`}</p>
                  <p className="text-white/40 text-xs mt-0.5">
                    Quota journalier : <span className={giftUsed >= DAILY_GIFT_QUOTA ? 'text-red-400' : 'text-[#a78bfa]'}>{giftUsed}/{DAILY_GIFT_QUOTA}</span> offerts aujourd&apos;hui
                  </p>
                </div>

                {friends.length === 0 ? (
                  <p className="text-white/30 text-sm text-center py-4">Aucun ami pour l&apos;instant</p>
                ) : (
                  <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
                    {friends.map(f => {
                      const quotaFull = giftUsed >= DAILY_GIFT_QUOTA
                      return (
                        <div key={f.userId} className="flex items-center gap-3 rounded-xl px-3 py-2.5" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}>
                          {f.avatarUrl
                            ? <img src={f.avatarUrl} className="w-8 h-8 rounded-full flex-shrink-0" alt={f.username} />
                            : <div className="w-8 h-8 rounded-full bg-[#7b2bff]/40 flex-shrink-0" />}
                          <div className="flex-1 min-w-0">
                            <p className="text-white text-xs font-semibold truncate">{f.username ?? f.userId}</p>
                          </div>
                          <button
                            onClick={() => handleGift(f.userId)}
                            disabled={quotaFull || !!gifting}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:scale-105 active:scale-95"
                            style={{ background: quotaFull ? 'rgba(255,255,255,0.06)' : 'rgba(123,43,255,0.5)', border: '1px solid rgba(180,130,255,0.4)', color: quotaFull ? 'rgba(255,255,255,0.3)' : '#e0d0ff' }}
                          >
                            {gifting === f.userId
                              ? <div className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin" />
                              : <><Gift size={11} /> {quotaFull ? 'Max' : 'Offrir'}</>}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center gap-6 w-full">
            <div className="flex flex-col items-center gap-2">
              <img
                src="/assets/branding/void-logo-polished.png"
                className="w-[70vw] max-w-[260px]"
                alt="VOID"
              />
              <p className="text-white/30 text-xs uppercase tracking-widest">
                Ouvre · Découvre · Collectionne
              </p>
            </div>

            {/* Panneau message */}
            <div
              className="flex flex-col items-center gap-3.5 px-7 py-6 rounded-2xl bg-white/[0.03] border border-white/10 backdrop-blur-xl w-[88vw] max-w-[340px]"
              style={{ boxShadow: '0 0 45px rgba(123,43,255,0.18)', cursor: !user ? 'pointer' : 'default' }}
              onClick={!user ? () => signIn('twitch') : undefined}
              role={!user ? 'button' : undefined}
            >
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center flex-shrink-0"
                style={{
                  background: 'linear-gradient(135deg,#7b2bff,#a855f7)',
                  boxShadow: '0 0 22px rgba(123,43,255,0.55)',
                }}
              >
                {!user
                  ? <LinkIcon size={24} className="text-white" />
                  : <Coins size={24} className="text-white" />}
              </div>

              <div className="text-center">
                <p className="text-white font-bold text-base">
                  {!user ? 'Pas connecté' : 'Aucun booster'}
                </p>

                {!user ? (
                  <p className="text-white/45 text-sm mt-1.5 leading-relaxed">
                    Connecte-toi pour ouvrir tes boosters et commencer ta collection.
                  </p>
                ) : (
                  <p className="text-white/45 text-sm mt-1.5 leading-relaxed">
                    Va en acheter en{' '}
                    <span className="text-[#a78bfa] font-bold">points de chaîne</span>{' '}
                    chez ton streamer préféré&nbsp;!
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
