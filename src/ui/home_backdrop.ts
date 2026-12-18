// Shared artwork for the home, reset form and pre-game menus.
import orchard from './landing_preview/orchard.webp';
import wanderseed from './landing_preview/wanderseed.webp';

const CSS = `
.menu-backdrop-art { position: fixed; inset: 0; z-index: 0; background: #0a1120; }
.menu-backdrop-art img {
  position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover;
}
.menu-backdrop-scrim {
  position: absolute; inset: 0;
  background: linear-gradient(180deg, #041022c9, #060d19eb 55%, #060c17 100%),
    linear-gradient(90deg, #05132788, transparent 70%);

}
`;

let cssInstalled = false;
function ensureCss(): void {
  if (cssInstalled) return;
  cssInstalled = true;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
}

// Mounts the backdrop into `root`, behind everything already in it.
// Returns a stop() that tears the layer down when the screen resolves.
export function startBackdrop(root: HTMLElement, before?: HTMLElement): () => void {
  ensureCss();
  const layer = document.createElement('div');
  layer.className = 'menu-backdrop-art';
  const img = document.createElement('img');
  img.src = root.classList.contains('menu') ? orchard : wanderseed;
  // Decorative: the page says what it is in text, so a screen reader has
  // nothing to gain from this.
  img.alt = '';
  layer.appendChild(img);
  const scrim = document.createElement('div');
  scrim.className = 'menu-backdrop-scrim';
  layer.appendChild(scrim);
  if (before) root.insertBefore(layer, before);
  else root.insertBefore(layer, root.firstChild);
  return () => layer.remove();
}
