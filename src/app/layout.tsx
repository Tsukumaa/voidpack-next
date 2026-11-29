import type { Metadata, Viewport } from 'next'
import { Inter, Cinzel } from 'next/font/google'
import { Providers } from '@/components/layout/Providers'
import { MusicPlayer } from '@/components/layout/MusicPlayer'
import { SiteBackground } from '@/components/layout/SiteBackground'
import './globals.css'

const inter  = Inter({ subsets: ['latin'], variable: '--font-inter' })
const cinzel = Cinzel({ subsets: ['latin'], weight: ['400','600','700','900'], variable: '--font-cinzel' })

export const metadata: Metadata = {
  title: 'VOID Pack',
  description: 'Ouvre des boosters. Révèle tes cartes. Affronte tes amis.',
  icons: { icon: '/assets/branding/void-favicon.png' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#06010e',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${inter.variable} ${cinzel.variable}`}>
      <body className="font-sans bg-[#06010e] text-[#f6f1ff] min-h-svh overflow-x-hidden antialiased">
        {/* Fond image fixe + rochers flottants (réglables dans l'admin) */}
        <SiteBackground />
        {/* Contenu */}
        <div className="relative z-[2]">
          <Providers>{children}</Providers>
        </div>
        <MusicPlayer />
      </body>
    </html>
  )
}
