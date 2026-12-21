import { resultPortrait } from '../render/champions/portrait';
import { setPortrait } from './champion_art';
import { TEAM_TINT } from './team_look';

export function resultHero(id: string, skin: number, won: boolean) {
  const host = document.createElement('div');
  host.className = 'result-hero';
  host.setAttribute('aria-hidden', 'true');
  const image = document.createElement('img');
  image.alt = '';
  host.append(image);
  const tint = TEAM_TINT[0];
  setPortrait(image, id, tint);
  void resultPortrait(id, skin, tint, won)
    .then((url) => {
      if (!url || !host.isConnected) return;
      const pose = document.createElement('img');
      pose.alt = '';
      pose.onload = () => {
        host.classList.add('rendered');
        host.replaceChildren(pose);
      };
      pose.src = url;
    })
    .catch(() => {
      /* The painted portrait remains when WebGL is unavailable. */
    });
  return host;
}
