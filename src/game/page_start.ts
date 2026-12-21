// What this page's matches start on (quality_start.ts), read off the
// browser: the address, the player's setting, and whether the browser
// says it draws its 3D without a graphics card. A browser asked for a
// context that must not come with a major performance caveat refuses it
// when all it has is a software renderer, and gives a plain one all the
// same: that pair of answers is the whole test, and it reads nothing of
// the machine (never the name of a graphics card, PRIVACY.md). What a
// browser counts as such a caveat is its own to say, so the answer is
// told to the seat report (render/quality_dial.ts) and decides nothing.
//
// The contexts are asked for on canvases of the check's own and handed
// back at once (picture_check.ts). A browser found to draw with its
// graphics card is not asked again; one found in software is asked again
// at the next match, the setting being one a person can turn on.

import { ladderOverride } from './map_quality';
import { handBack, type PictureCanvas } from './picture_check';
import type { StartFacts } from './quality_start';
import { getSettings } from './settings';

// One try. No context at all is not software: the page says that itself
// before a match is entered (picture_check.ts).
export function drawsInSoftware(makeCanvas: () => PictureCanvas): boolean {
  try {
    const fast = makeCanvas().getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (fast) {
      handBack(fast);
      return false;
    }
    const plain = makeCanvas().getContext('webgl2');
    if (!plain) return false;
    handBack(plain);
    return true;
  } catch {
    return false;
  }
}

let hardware = false;

export function softwarePicture(): boolean {
  if (hardware || typeof document === 'undefined') return false;
  const software = drawsInSoftware(() => document.createElement('canvas'));
  hardware = !software;
  return software;
}

export function pageStart(): StartFacts {
  return {
    asked: ladderOverride(window.location.search),
    setting: getSettings().graphics,
    software: softwarePicture(),
  };
}
