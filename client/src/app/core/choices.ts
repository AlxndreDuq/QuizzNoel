/** Symbole et couleur de chaque emplacement de réponse (voir README, « Affichage des choix »). */
export const CHOICE_STYLES = [
  // Tons désaturés : moins criards, mais assez foncés pour garder le texte blanc lisible.
  { symbol: '★', label: 'Étoile', color: '#a3443f' },
  { symbol: '♥', label: 'Cœur', color: '#47745a' },
  { symbol: '●', label: 'Rond', color: '#a8873f' },
  { symbol: '▲', label: 'Sapin', color: '#476791' },
] as const;

export function formatSeconds(ms: number): string {
  return String(Math.ceil(ms / 1000));
}
