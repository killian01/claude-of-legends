// Identify the open cards the player actually saw. The wire rounds the
// clock to hundredths. A second stack can have the same cards at the
// same time, but the seat then holds one more Graft.
export function graftOfferKey(cards: readonly string[], at: number, held: number): string {
  return `${held}:${Math.round(at * 100)}:${cards.join(',')}`;
}
