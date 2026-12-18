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
    const { rows, total } = page.ladder;
    renderLandingLadder(list, page, play);
    const title = list.querySelector('h2')!;
    const lead = list.querySelector('.pg-ladder-lead')!;
    if (isLive) {
      title.textContent = rows.length ? `Global top ${rows.length}` : 'No scores yet';
      const first = rows[0];
      if (first) {
        const leader = el('div', 'board-leader');
        const badge = el('img', '');
        badge.src = '/icons/tiers/legend.webp';
        badge.alt = '';
        badge.loading = 'lazy';
        leader.append(
          badge,
          el('small', '', 'Rank 1'),
          el('b', '', first.name),
          el('span', '', `${first.points.toLocaleString('en-US')} points`),
        );
        list.append(leader);
      } else list.querySelector('.ghost')?.remove();
      lead.textContent = `${total.toLocaleString('en-US')} players · Ranked by points`;
      list.querySelector('.pg-ladder-join')?.remove();
    } else {
      title.textContent = 'Local scores';
      const button = list.querySelector('.pg-ladder-join button');
      if (button) button.textContent = 'Play 5v5';
      lead.textContent = total ? 'Matches on this test server' : 'No matches scored here yet.';
      list.querySelector('.ghost')?.remove();
    }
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
