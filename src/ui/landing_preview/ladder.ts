import { asLandingPage, type LandingPage } from '../../net/landing';
import { renderLandingLadder } from '../landing_ladder';
import { el } from '../menu';

// The preview plays on a separate server. Never attribute a public rank to a local guest.
export function previewLadder(
  host: HTMLElement,
  localPage: Promise<LandingPage | null>,
  play: () => void,
): void {
  host.className = 'pg-sec preview-board';
  const heading = el('div', 'pg-sec-head');
  const tabs = el('div', 'board-tabs');
  const online = el('button', '', 'Public');
  const local = el('button', '', 'Local');
  tabs.append(online, local);
  heading.append(el('h2', 'pg-h2', 'Ladder'), tabs);
  const liveList = el('div', 'pg-ladder');
  const localList = el('div', 'pg-ladder');
  host.append(heading, liveList, localList);
  function show(isLive: boolean): void {
    online.setAttribute('aria-pressed', String(isLive));
    local.setAttribute('aria-pressed', String(!isLive));
    liveList.hidden = !isLive;
    localList.hidden = isLive;
  }
  online.onclick = () => show(true);
  local.onclick = () => show(false);
  show(true);
  function display(list: HTMLElement, page: LandingPage, isLive: boolean): void {
    renderLandingLadder(list, page, play);
    list.querySelector('h2')!.textContent = isLive ? 'World rankings' : 'Local scores';
    if (isLive) list.querySelector('.pg-ladder-join')?.remove();
  }
  void localPage.then((page) => {
    if (page) display(localList, page, false);
    else localList.textContent = 'Test server offline.';
  });
  async function load(): Promise<void> {
    liveList.textContent = 'Loading scores…';
    try {
      const result = await fetch('/__preview/ladder', {
        credentials: 'omit',
        signal: AbortSignal.timeout(7000),
      });
      if (!result.ok) throw new Error();
      const page = asLandingPage({ ladder: await result.json() });
      if (!page) throw new Error();
      display(liveList, page, true);
    } catch {
      const retry = el('button', 'map-action', 'Retry');
      retry.onclick = load;
      liveList.replaceChildren(el('p', '', 'Public scores unavailable.'), retry);
    }
  }
  void load();
}
