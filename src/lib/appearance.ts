// Apparence du site réglable depuis l'admin (onglet Params) sans redéployer :
// fond d'écran et cailloux flottants. Valeurs stockées dans la table settings.
export const SITE_BACKGROUND_KEY = 'site_background_url'
export const SITE_ROCKS_KEY      = 'site_rocks_url'

export const DEFAULT_BACKGROUND = '/assets/bg-void.png'
export const DEFAULT_ROCKS      = '/assets/rocks.png'

// Valeur spéciale : cailloux masqués
export const ROCKS_HIDDEN = 'none'

export interface Appearance {
  background: string     // URL de l'image de fond
  rocks: string | null   // URL des cailloux, null = masqués
}

export function resolveAppearance(background?: string | null, rocks?: string | null): Appearance {
  return {
    background: background?.trim() || DEFAULT_BACKGROUND,
    rocks: rocks?.trim() === ROCKS_HIDDEN ? null : (rocks?.trim() || DEFAULT_ROCKS),
  }
}

// Événement / canal pour appliquer un changement tout de suite (onglet admin + autres onglets)
export const APPEARANCE_EVENT   = 'appearance-changed'
export const APPEARANCE_CHANNEL = 'voidpack-appearance'
export const APPEARANCE_STORAGE = 'voidpack_appearance'
