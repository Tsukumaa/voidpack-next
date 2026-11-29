'use client'

import {
  Flame,
  Palette,
  Shield,
  LogOut,
  Link as LinkIcon,
} from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useGameStore } from '@/store/game'
import { useSocialStore } from '@/store/social'
import { signIn, signOut } from 'next-auth/react'
import { cn } from '@/lib/utils'
import { ShopModal } from '@/components/game/ShopModal'
import { VoidDayBanner } from '@/components/layout/VoidDayBanner'
import { RaidBanner } from '@/components/layout/RaidBanner'
import { SettingsButton } from '@/components/layout/SettingsButton'
import { AdventButton } from '@/components/layout/AdventButton'
import { ChristmasGarland } from '@/components/layout/ChristmasEffects'

function xpForLevel(lvl: number) {
  return Math.floor(200 * Math.pow(1.18, lvl - 1))
}

function getLevelProgress(xp: number, level: number) {
  let cumulative = 0

  for (let i = 1; i < level; i++) {
    cumulative += xpForLevel(i)
  }

  const needed = xpForLevel(level)
  const inLevel = xp - cumulative

  return Math.min(
    100,
    Math.max(0, Math.round((inLevel / needed) * 100))
  )
}

export function StatusBar() {
  const { user, profile } = useGameStore((s) => ({
    user: s.user,
    profile: s.profile,
  }))

  const streak = useSocialStore(s => s.streak)
  const [showShop, setShowShop] = useState(false)

  // Expose la hauteur réelle du header (variable bandeau Void Day compris) en --header-h,
  // pour que les barres sticky des pages se placent juste en dessous.
  const headerRef = useRef<HTMLElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const root = document.documentElement
    const ro = new ResizeObserver(() => root.style.setProperty('--header-h', `${el.offsetHeight}px`))
    ro.observe(el)
    return () => { ro.disconnect(); root.style.removeProperty('--header-h') }
  }, [])

  async function handleAuth() {
    if (user) {
      await signOut({ callbackUrl: '/pack' })
    } else {
      await signIn('twitch', { callbackUrl: '/pack' })
    }
  }

  const xpPercent = profile
    ? getLevelProgress(profile.xp ?? 0, profile.level ?? 1)
    : 0

  return (
    <header ref={headerRef} className="sticky top-0 z-50 px-3 pt-3 pb-2">

      <div ref={rowRef} className="relative max-w-2xl mx-auto flex items-center justify-between gap-2">

        {/* Mode Noël : guirlande accrochée sous les éléments de cette rangée */}
        <ChristmasGarland rowRef={rowRef} />

        {/* Profil */}
        {user ? (
        <Link href="/profil" aria-label="Mon profil" className="relative min-w-0 block group transition-transform hover:scale-[1.03] active:scale-95">

          <div className="flex items-center gap-2 px-3 py-2 rounded-full bg-[#0a0612] border border-white/[0.06] backdrop-blur-xl min-w-0 transition-colors group-hover:bg-[#140b24]">

            <div className="w-8 h-8 rounded-full overflow-hidden bg-gradient-to-br from-[#4a9e6a] to-[#7b2bff] flex items-center justify-center flex-shrink-0">

              {profile?.avatar_url ? (
                <Image
                  src={profile.avatar_url}
                  alt=""
                  width={32}
                  height={32}
                  className="object-cover"
                  unoptimized
                />
              ) : (
                <span className="text-[10px] font-bold">
                  {profile?.username?.[0]?.toUpperCase() ?? '?'}
                </span>
              )}

            </div>

            <div className="min-w-0">
              <p className="text-xs font-bold truncate max-w-[120px]" style={{ fontFamily: 'var(--font-cinzel)', color: '#b97cff', letterSpacing: '.04em' }}>
                {profile?.username ?? 'Joueur'}
              </p>
              <p className="text-[10px]" style={{ color: 'rgba(185,124,255,.50)' }}>
                Niveau {profile?.level ?? 1}
              </p>
            </div>

            <div className="w-px h-4 bg-white/10 hidden xs:block" />

            <div className="flex items-center gap-1 text-xs font-bold shrink-0" style={{ fontFamily: 'var(--font-cinzel)' }}>
              <Flame size={13} className="text-[#ff9a3d]" />
              <span style={{ color: 'rgba(185,124,255,.80)' }}>
                {streak ?? 0}j
              </span>
            </div>

          </div>

          <div
            className="absolute inset-0 rounded-full pointer-events-none p-[2px]"
            style={{
              background: `conic-gradient(
                from -90deg,
                #4a9e6a,
                #7b2bff ${xpPercent}%,
                rgba(255,255,255,.07) ${xpPercent}%
              )`,
              WebkitMask:
                'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
              WebkitMaskComposite: 'xor',
              maskComposite: 'exclude',
            }}
          />

        </Link>
        ) : (
          <div className="flex items-center gap-2 px-3 py-2 rounded-full bg-[#0a0612] border border-white/[0.06] backdrop-blur-xl">
            <div className="w-8 h-8 rounded-full overflow-hidden bg-gradient-to-br from-[#4a9e6a] to-[#7b2bff] flex items-center justify-center flex-shrink-0">
              <span className="text-[10px] font-bold">?</span>
            </div>
            <span className="text-xs font-bold text-white/50">Pas connecté</span>
          </div>
        )}

        {/* Actions */}
        <div data-garland-group="" className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0">

          <AdventButton loggedIn={!!user} />

          {profile?.is_admin && (
            <Link
              href="/admin"
              aria-label="Admin"
              className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all hover:scale-105 hover:brightness-125 hover:shadow-[0_0_14px_rgba(168,85,247,.5)] active:scale-95"
              style={{
                background:
                  'linear-gradient(135deg,#7b2bff,#a855f7)',
              }}
            >
              <Shield size={15} />
            </Link>
          )}

          {user && (
          <button
            onClick={() => setShowShop(true)}
            className="flex items-center gap-1 px-3 py-2 rounded-full transition-all hover:scale-105 hover:bg-[rgba(123,43,255,.25)] hover:border-[rgba(185,124,255,.5)] active:scale-95 bg-[rgba(123,43,255,.12)] border border-[rgba(185,124,255,.28)]"
          >
            <Palette size={13} style={{ color: '#b97cff' }} />
            <span className="hidden sm:inline text-xs font-bold uppercase" style={{ fontFamily: 'var(--font-cinzel)', color: '#b97cff', letterSpacing: '.06em' }}>
              Style
            </span>
          </button>
          )}

          <button
            onClick={handleAuth}
            className={cn(
              'flex items-center gap-1 px-3 py-2 rounded-full text-xs font-bold transition-all hover:scale-105 active:scale-95',
              user
                ? 'bg-white/5 border border-white/10 hover:bg-[#ff4757]/15 hover:border-[#ff4757]/40 hover:text-[#ff8a95]'
                : 'bg-[#7b2bff]/20 border border-[#7b2bff]/40 hover:bg-[#7b2bff]/35 hover:border-[#7b2bff]/70'
            )}
          >
            {user ? <LogOut size={13} /> : <LinkIcon size={13} />}

            {user ? (
              <span className="hidden sm:inline">Déconnexion</span>
            ) : (
              <span>Se connecter</span>
            )}
          </button>

          <SettingsButton inline />

        </div>

      </div>

      <VoidDayBanner />
      <RaidBanner />

      {showShop &&
        createPortal(
          <ShopModal onClose={() => setShowShop(false)} />,
          document.body
        )}
    </header>
  )
}
