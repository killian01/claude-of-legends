// The shots scripts/photo_shoot.mjs takes, each a scene of the match's own
// sim and renderer (src/dev/photo.ts Scene) and the takes of it, the kept
// one named by `keep`. Spots are meters: on the Star Orchard the map's own x
// and z, on the planet across and ahead of the spot the scene stands on.
// Heights are over the ground at the look. The Star Orchard's sun comes from
// +x and +z: a body turned that way is lit, one seen from there reads whole.

export const SHOTS = [
  {
    id: 'orchard-bridge',
    family: 'map',
    about:
      'Ashvyn stands on a bridge between the forest and the lanes of the Star Orchard, the 5v5 map. Behind the trees, the blue base and the golden crescent over it.',
    scene: {
      place: 'orchard',
      cast: [{ who: 'ashvyn', at: [113, 80.8], face: [100, 80.8] }],
    },
    keep: 0,
    takes: [
      { t: 0.5, view: { eye: [125, 3.4, 81.4], look: [112, 4.8, 75.6], fov: 32 } },
      { t: 0.5, view: { eye: [134, 5.5, 86], look: [112, 5, 79], fov: 22 } },
    ],
  },
  {
    id: 'orchard-blue-base',
    family: 'map',
    about:
      'Inside the blue base of the Star Orchard, the 5v5 map, at ground level: Ysmer walks in between its two guardians, toward the crystal of the Sanctum and the crescent behind it.',
    scene: {
      place: 'orchard',
      cast: [{ who: 'ysmer', at: [46.9, 54.8], face: [36, 46] }],
    },
    keep: 0,
    takes: [{ t: 0.5, view: { eye: [52, 1.6, 66], look: [34, 8, 42], fov: 50 } }],
  },
];
