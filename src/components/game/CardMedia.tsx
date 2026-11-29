'use client'
import React, { useEffect, useRef } from 'react'

function isVideo(url: string) {
  return /\.(webm|mp4|ogg|mov)(\?.*)?$/i.test(url)
}

interface CardMediaProps {
  src: string
  alt: string
  className?: string
}

// Vidéo de carte : lue seulement quand elle est à l'écran (sur une grille, des dizaines
// de vidéos en boucle hors écran consommaient du processeur pour rien).
function CardVideo({ src, className }: { src: string; className: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = ref.current
    if (!v || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) v.play().catch(() => {})
      else v.pause()
    }, { rootMargin: '100px' })
    io.observe(v)
    return () => io.disconnect()
  }, [src])
  return (
    <video
      ref={ref}
      src={src}
      autoPlay
      loop
      muted
      playsInline
      preload="metadata"
      className={className}
      style={{ objectFit: 'cover' }}
    />
  )
}

export function CardMedia({ src, alt, className = 'absolute inset-0 w-full h-full object-cover' }: CardMediaProps) {
  if (isVideo(src)) return <CardVideo src={src} className={className} />
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" decoding="async" draggable={false} className={className} />
}
