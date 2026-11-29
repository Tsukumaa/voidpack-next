// Taux d'apparition et pity des boosters : source unique pour le tirage (serveur)
// et l'affichage (bulle « ? » de la collection).

// Probabilité (en %) qu'une carte tirée soit de cette rareté.
// Le tirage choisit d'abord la rareté avec ces taux, puis une carte de cette rareté :
// les taux restent exacts quel que soit le nombre de cartes par rareté.
export const DROP_RATES: Record<string, number> = {
  common:    60,
  rare:      24,
  epic:      13,
  legendary: 2.5,
  void:      0.5,
}

export const RARITY_RANK: Record<string, number> = { common: 0, uncommon: 0, rare: 1, epic: 2, legendary: 3, void: 4 }

// Pity : nombre maximum de boosters pour obtenir une carte de cette rareté.
// Legendary : le N-ième booster consécutif sans Legendary ni VOID en contient une d'office.
// VOID : idem pour VOID (une Legendary ne remet pas ce compteur à zéro).
// Seuils calés pour ne servir qu'aux séries vraiment malchanceuses (~5 % des séries) :
// en moyenne une Legendary+ tous les ~7 boosters et une VOID tous les ~40.
export const PITY = {
  legendary: 45,
  void: 120,
} as const

export const CARDS_PER_BOOSTER = 5
