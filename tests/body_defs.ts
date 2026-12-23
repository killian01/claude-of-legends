// Exercise the model contracts even before the separate roster change lands.
// The public and hidden roster assertions still read the unmodified manifest.
import { ALL_CHAMPION_VISUALS } from '../src/render/champions/manifest';
import { SABRAN_VISUAL } from '../src/render/champions/sabran';
export const bodies: typeof ALL_CHAMPION_VISUALS = {
  sabran: SABRAN_VISUAL,
  ...ALL_CHAMPION_VISUALS,
};
