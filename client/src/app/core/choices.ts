/** Symbole et couleur de chaque emplacement de réponse (voir README, « Affichage des choix »). */
export const CHOICE_STYLES = [
  { symbol: '★', label: 'Étoile', color: '#c62828' },
  { symbol: '♥', label: 'Cœur', color: '#2e7d32' },
  { symbol: '●', label: 'Rond', color: '#d4a017' },
  { symbol: '▲', label: 'Sapin', color: '#1565c0' },
] as const;

export function formatSeconds(ms: number): string {
  return String(Math.ceil(ms / 1000));
}
