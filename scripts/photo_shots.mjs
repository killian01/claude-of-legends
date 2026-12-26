// The shots scripts/photo_shoot.mjs takes, each a scene of the match's own
// sim and renderer (src/dev/photo.ts Scene) and the takes of it, the kept
// one named by `keep`.
//
// Spots are meters: on the Star Orchard the map's own x and z, on the planet
// across and ahead of the spot the scene stands on. Here they are laid out as
// the picture shows them: `frame` turns "so far to the right, so far away"
// from a spot, for a camera looking a given way, into the scene's own. Heights
// are over the ground at the look. The sun comes from +x and +z on both maps,
// so a camera looking toward -x has it over its shoulder.

const round = (n) => Math.round(n * 100) / 100;

function frame([x, z], [dx, dz]) {
  const n = Math.hypot(dx, dz);
  const [ax, az] = [dx / n, dz / n];
  const at = (right, away) => [
    round(x + right * az + away * ax),
    round(z - right * ax + away * az),
  ];
  const point = ([right, away, height]) => {
    const [px, pz] = at(right, away);
    return [px, height, pz];
  };
  // `lens` blurs what is off `focus`, or off the look without one.
  const view = (eye, look, fov, lens = 0, focus = null) => ({
    eye: point(eye),
    look: point(look),
    fov,
    ...(lens ? { aperture: lens } : {}),
    ...(focus ? { focus: point(focus) } : {}),
  });
  return { at, view };
}

// Each view at each moment, the moments first.
const each = (times, views, more = {}) =>
  times.flatMap((t) => views.map((view) => ({ t, view, ...more })));

const OVER_SHOULDER = [-0.97, 0.23];

// ---------------------------------------------------------------- places

const lookout = frame([116, 80.8], [-0.89, -0.46]);
const base = frame([24, 38], [-0.72, -0.69]);
const clearing = frame([160.2, 133.8], [-0.75, 0.66]);
const span = frame([113.5, 80.8], [-0.91, -0.41]);
const spire = frame([0, 0], OVER_SHOULDER);
const lake = frame([0, 0], OVER_SHOULDER);
const LAKE = [0, 17, 78];

const places = [
  {
    id: 'orchard-bridge',
    family: 'map',
    about:
      'Dain crosses a bridge of the Star Orchard, the 5v5 map: iron thorns on both sides, the forest ahead, and beyond it the blue base under its golden crescent.',
    scene: {
      place: 'orchard',
      cast: [{ who: 'dain', at: [115.4, 80.8], face: [100, 80.8] }],
      script: [{ t: 0, who: 0, do: 'move', at: [106, 80.8] }],
    },
    keep: 4,
    takes: [
      { t: 0.7, view: span.view([-1.4, -12, 3.4], [-1.6, 0, 4.4], 34) },
      { t: 0.7, view: span.view([0, -11.6, 3], [-2.2, 0, 4.2], 36) },
      { t: 0.7, view: span.view([1, -11, 3.6], [-1.6, 0, 4.2], 38) },
      { t: 0.7, view: span.view([-1.4, -10.4, 2.6], [-1.4, 0, 4.4], 38) },
      { t: 1, view: span.view([0.4, -12.6, 4.4], [-1.8, 0, 4], 34) },
    ],
  },
  {
    id: 'orchard-over-the-forest',
    family: 'map',
    about:
      'Ashvyn looks over the forest of the Star Orchard, the 5v5 map, from a bridge. Beyond the lane wall stands the blue base, its crystal lit, under the golden crescent.',
    scene: {
      place: 'orchard',
      cast: [{ who: 'ashvyn', at: [118, 80.8], face: [100, 80.8] }],
      script: [{ t: 0, who: 0, do: 'move', at: [106, 80.8] }],
    },
    keep: 3,
    takes: [
      { t: 0.9, view: lookout.view([4.4, -19, 7.6], [-0.6, 0, 5.3], 25) },
      { t: 0.9, view: lookout.view([1.5, -14, 5.2], [-1, 0, 4.9], 25) },
      { t: 0.9, view: lookout.view([0.5, -9.5, 3.2], [-2.2, 0, 4.3], 34) },
      { t: 0.9, view: lookout.view([3, -17, 6], [-1.2, 0, 5.4], 22.5) },
      { t: 0.9, view: lookout.view([2.4, -9, 2.6], [-1.6, 0, 4.4], 36) },
      { t: 1.3, view: lookout.view([1.5, -14, 4.6], [-1.6, 0, 5], 23) },
      { t: 0.9, view: lookout.view([6.5, -18, 7.8], [-0.4, 0, 5], 27) },
    ],
  },
  {
    id: 'orchard-blue-base',
    family: 'map',
    about:
      'Inside the blue base of the Star Orchard, the 5v5 map, at ground level: Elowen by the fountain, under the golden crescent that defends it.',
    scene: {
      place: 'orchard',
      cast: [{ who: 'elowen', at: base.at(-2.6, 0), face: base.at(4, 14) }],
    },
    keep: 5,
    takes: [
      { t: 0.5, view: base.view([1.5, -8.5, 1.5], [0.4, 0, 4.4], 44) },
      { t: 0.5, view: base.view([-1.5, -9, 1.2], [1, 0, 4.6], 42) },
      { t: 0.5, view: base.view([3.5, -7.5, 1.8], [-0.4, 0, 4.2], 46) },
      { t: 0.5, view: base.view([0.5, -7, 1.1], [0.2, 0, 4.2], 50) },
      { t: 0.5, view: frame([44, 54], [-0.6, -0.8]).view([4, -14, 1.3], [-1, 0, 4], 40) },
      { t: 0.5, view: base.view([2.4, -10.5, 2.2], [0.2, 0, 4.4], 36) },
    ],
  },
  {
    id: 'orchard-forest',
    family: 'map',
    about:
      'Sylra on a camp seal in the forest of the Star Orchard, the 5v5 map. Crystal rocks, blue trees and the black walls of the old garden close in around her, and the lanes run on both sides.',
    scene: {
      place: 'orchard',
      shadow: 18,
      cast: [{ who: 'sylra', at: clearing.at(0.4, 0), face: clearing.at(-3, -5) }],
    },
    keep: 0,
    takes: [
      { t: 0.5, view: clearing.view([-4, -9.5, 1.8], [0.4, 0, 3], 46, 0.012, [0.4, 0, 3]) },
      { t: 0.5, view: clearing.view([-4.6, -8.4, 1.3], [0.6, 0, 3], 50, 0.012, [0.4, 0, 3]) },
      { t: 0.5, view: clearing.view([-2.6, -10.4, 2.4], [0.4, 0, 2.8], 44, 0.012, [0.4, 0, 3]) },
      { t: 0.5, view: clearing.view([-5.4, -9.5, 2.2], [0.8, 0, 3], 46, 0.012, [0.4, 0, 3]) },
      { t: 0.5, view: clearing.view([-3.4, -7.4, 1.6], [0.8, 0, 2.8], 52, 0.012, [0.4, 0, 3]) },
    ],
  },
  {
    id: 'planet-spire',
    family: 'map',
    about:
      'The spire of the Sanctuary over Ostrand, on the small round planet of the battle royale and the Thornfray. The chests that glow around it are caches.',
    scene: {
      place: 'planet',
      on: [0, 80, 0.01],
      // His cape is his side's color: seen as a foe, it is red.
      viewer: 1,
      cast: [{ who: 'ostrand', at: spire.at(5.2, -12.5), face: spire.at(0, 0) }],
    },
    keep: 0,
    takes: [
      { t: 0.5, view: spire.view([1, -22, 1], [1.6, 0, 13], 58) },
      { t: 0.5, view: spire.view([0, -24, 1.3], [1.8, 0, 13], 54) },
      { t: 0.5, view: spire.view([1.5, -20, 0.8], [1.4, 0, 13.5], 62) },
      { t: 0.5, view: spire.view([7.5, -20, 0.8], [1.6, 0, 13.4], 60) },
      { t: 0.5, view: spire.view([9, -17.5, 1.4], [1.4, 0, 12], 64) },
      { t: 0.5, view: spire.view([-3, -27, 1.8], [2.4, 0, 13], 48) },
    ],
  },
  {
    id: 'planet-nightfall',
    family: 'map',
    about:
      'Night closes on the small round planet of the battle royale: the edge of the light crosses a lake and its bridge, and leaves Ysmer with her lantern on the dark side.',
    scene: {
      place: 'planet',
      on: LAKE,
      dusk: { at: lake.at(0, 12), from: 24 },
      cast: [{ who: 'ysmer', at: lake.at(-1.6, -13.4), face: lake.at(6, -2) }],
    },
    keep: 2,
    takes: [
      { t: 0.5, view: lake.view([-6, -24, 7.4], [2.4, -4, 0.4], 44) },
      { t: 0.5, view: lake.view([0, -30, 14], [1, -5, 0], 38) },
      { t: 0.5, view: lake.view([3, -27, 9.5], [0.4, -5, 0.4], 38) },
      { t: 0.5, view: lake.view([-3.5, -21, 3], [2, -2, 1.8], 46) },
      { t: 0.5, view: lake.view([-9, -25, 10], [2, -5, 0], 42) },
    ],
  },
];

// ---------------------------------------------------------------- bodies

const plaza = frame([113, 113], [-0.98, 0.1]);
const lane = frame([156, 154], [-0.88, -0.47]);
const court = frame([46.9, 54.8], [-0.95, -0.3]);
const edge = frame([181, 97], [-0.9, 0.42]);
const redCourt = frame([189, 182], [0.8, 0.6]);

const bodies = [
  {
    id: 'ashvyn-full-draw',
    family: 'body',
    about:
      'Ashvyn at full draw on the plaza of the Star Orchard: a bare skull under a violet hood, and an arrow of light on the Nightbow.',
    scene: {
      place: 'orchard',
      shadow: 10,
      cast: [
        { who: 'ashvyn', at: plaza.at(0, 0), face: plaza.at(6, -5) },
        { who: 'torv', team: 1, at: plaza.at(5.8, -4.8) },
      ],
      script: [{ t: 0.05, who: 0, do: 'attack', target: 1 }],
    },
    keep: 3,
    takes: each(
      [0.3, 0.35, 0.4],
      [
        plaza.view([1, -5, 2.3], [0.8, 0, 2.75], 36, 0.014, [0, 0, 3]),
        plaza.view([2.6, -4.4, 2.5], [0.9, 0, 3.05], 36, 0.014, [0, 0, 3]),
      ],
    ),
  },
  {
    id: 'dain-blue-ember',
    family: 'body',
    about:
      'Dain in Blue Ember, the skin his takedowns earn: both fists burning blue on a lane of the Star Orchard.',
    scene: {
      place: 'orchard',
      shadow: 10,
      cast: [{ who: 'dain', skin: 4, at: lane.at(0, 0), face: lane.at(-0.6, -5) }],
      script: [{ t: 0.05, who: 0, do: 'cast', key: 'E', at: lane.at(0, -3) }],
    },
    keep: 4,
    takes: each(
      [0.4, 0.75, 1.1],
      [
        lane.view([-0.8, -7.4, 2.4], [0, 0, 2.3], 38, 0.012, [0, 0, 2.4]),
        lane.view([-2.4, -6.6, 1.7], [0, 0, 2.4], 38, 0.012, [0, 0, 2.4]),
      ],
    ),
  },
  {
    id: 'dain-blue-emberfall',
    family: 'body',
    about:
      'Emberfall in Blue Ember: the comet Dain calls down falls burning blue, over the warning ring that keeps the colour of his side.',
    scene: {
      place: 'orchard',
      shadow: 16,
      cast: [{ who: 'dain', skin: 4, at: lane.at(-2.6, -1.5), face: lane.at(1.6, 3) }],
      script: [{ t: 0.05, who: 0, do: 'cast', key: 'R', at: lane.at(1.6, 3) }],
    },
    keep: 3,
    takes: each(
      [0.8, 1.15, 1.45, 1.7, 2],
      [lane.view([-1, -13, 4.6], [0.4, 0, 3], 44), lane.view([-4.2, -11, 3.4], [0.2, 0, 3.2], 46)],
    ),
  },
  {
    id: 'dain-cinder-guard',
    family: 'body',
    about:
      'Dain lands in Cinder Guard on a lane of the Star Orchard: slabs of burning stone tear up around him while his shield holds.',
    scene: {
      place: 'orchard',
      shadow: 10,
      cast: [
        { who: 'dain', at: lane.at(2.4, 5), face: lane.at(-1, -3) },
        { who: 'maera', at: lane.at(-0.7, -1) },
      ],
      script: [
        { t: 0.05, who: 0, do: 'cast', key: 'W', at: lane.at(-0.3, -0.4) },
        // The ally he leapt to steps out of the picture.
        { t: 0.55, who: 1, do: 'place', at: [60, 20] },
      ],
    },
    keep: 2,
    takes: each(
      [0.75, 1.15, 1.45],
      [
        lane.view([-1.4, -5.4, 2.1], [-0.2, 0, 2.75], 42, 0.014, [-0.2, 0, 3]),
        lane.view([-0.6, -6.2, 1.6], [-0.2, 0, 2.6], 42, 0.014, [-0.2, 0, 3]),
      ],
    ),
  },
  {
    id: 'ysmer-walks-her-rounds',
    family: 'body',
    about:
      'Ysmer walks her rounds on a lane of the Star Orchard, her staff planted ahead of her and the lantern lit at the end of its chain.',
    scene: {
      place: 'orchard',
      shadow: 10,
      lamp: { who: 0, bone: 'Lamp', drop: 0.85, strength: 3 },
      // On the side of the tower beside her, which would shoot at her otherwise.
      viewer: 1,
      cast: [{ who: 'ysmer', team: 1, at: lane.at(0, 6.4), face: lane.at(0, -14) }],
      script: [{ t: 0, who: 0, do: 'move', at: lane.at(0, -14) }],
    },
    size: [1280, 720],
    keep: 0,
    // The lens keeps step with her, on the side away from the staff.
    takes: [1.4, 1.35, 1.45].map((t) => {
      const away = 6.4 - 3.65 * t;
      return {
        t,
        ev: 0.3,
        view: lane.view([-2.6, away - 7.8, 1.8], [0.8, away, 2.12], 43, 0.012, [0, away, 2.6]),
      };
    }),
  },
  {
    id: 'ysmer-hangs-a-lantern',
    family: 'body',
    about:
      'Ysmer hangs a burning lantern in the air of the blue base, on the Star Orchard. It stays lit for five seconds and heals the allies in its light.',
    scene: {
      place: 'orchard',
      shadow: 10,
      cast: [{ who: 'ysmer', at: court.at(0, 0), face: court.at(3, -5) }],
      script: [{ t: 0.05, who: 0, do: 'cast', key: 'W', at: court.at(1.7, -1.2) }],
    },
    keep: 3,
    takes: each(
      [0.4, 0.5, 0.65],
      [
        court.view([3, -5, 2], [0.7, 0, 2.6], 42, 0.014, [0.2, 0, 3]),
        court.view([3.8, -4.4, 2.2], [0.6, 0, 2.7], 42, 0.014, [0.2, 0, 3]),
      ],
    ),
  },
  {
    id: 'sylra-levels-her-staff',
    family: 'body',
    about:
      'Sylra levels her thorn staff at the edge of the forest of the Star Orchard, the green stone lit beside her face, as a Thorn Bolt leaves it.',
    scene: {
      place: 'orchard',
      shadow: 10,
      cast: [{ who: 'sylra', at: edge.at(0, 0), face: edge.at(-2, -6) }],
      script: [{ t: 0.05, who: 0, do: 'cast', key: 'Q', at: edge.at(-3, -8) }],
    },
    keep: 4,
    takes: each(
      [0.22, 0.32, 0.45],
      [
        edge.view([-0.6, -5.2, 2.3], [0.3, 0, 2.95], 38, 0.014, [0, 0, 3]),
        edge.view([0.8, -5, 2.5], [0.2, 0, 3], 38, 0.014, [0, 0, 3]),
      ],
    ),
  },
  {
    id: 'elowen-over-the-lake',
    family: 'body',
    about:
      'Elowen floats at the edge of a lake on the small round planet, arms open, her veil about to fall. The bridge behind her follows the curve of the ground.',
    scene: {
      place: 'planet',
      on: LAKE,
      shadow: 14,
      cast: [{ who: 'elowen', at: lake.at(4, -17.2), face: lake.at(1, -25) }],
      script: [{ t: 0.05, who: 0, do: 'cast', key: 'W', at: lake.at(-0.5, -25) }],
    },
    keep: 1,
    takes: each(
      [0.2, 0.3],
      [
        lake.view([3.4, -23.6, 2.9], [3.6, -17, 2.7], 42, 0.014, [4, -17.2, 3]),
        lake.view([2, -23.2, 2.6], [3.2, -17, 2.55], 43, 0.014, [4, -17.2, 3]),
        lake.view([5.4, -23.2, 3], [3.4, -17, 2.6], 42, 0.014, [4, -17.2, 3]),
      ],
    ),
  },
  {
    id: 'korrath-behind-his-shield',
    family: 'body',
    about:
      'Korrath guards the red base of the Star Orchard: a maul in one hand, and in the other a shield as tall as he is, a lion carved in it.',
    scene: {
      place: 'orchard',
      shadow: 12,
      cast: [{ who: 'korrath', team: 1, at: redCourt.at(2, 0), face: redCourt.at(4.8, -6) }],
      script: [{ t: 0.05, who: 0, do: 'cast', key: 'Q', at: redCourt.at(4, -4.4) }],
    },
    keep: 6,
    takes: [
      ...each(
        [0.36, 0.55, 0.9],
        [
          redCourt.view([4.4, -8, 1.6], [1.6, 0, 3.4], 42, 0.014, [2, 0, 3]),
          redCourt.view([2.8, -8.4, 1.2], [1.3, 0, 3.4], 42, 0.014, [2, 0, 3]),
        ],
      ),
      // Dark iron against the night: closer, and a longer exposure.
      {
        t: 0.36,
        ev: 0.7,
        view: redCourt.view([2.9, -8.4, 1.3], [1.9, 0, 3.05], 35, 0.014, [2, 0, 3]),
      },
    ],
  },
];

// ------------------------------------------------------------- creatures

const south = frame([189.48, 46.91], [-0.95, -0.3]);
const north = frame([40.13, 186.74], [-0.8, 0.6]);

const creatures = [
  {
    id: 'pyrefang-over-ashvyn',
    family: 'creature',
    about:
      'The Pyrefang, just risen on its ring at the elbow of the bottom lane of the Star Orchard, looks down at Ashvyn, who came to take it.',
    scene: {
      place: 'orchard',
      shadow: 22,
      cast: [{ who: 'ashvyn', at: south.at(8.4, -2.6), face: south.at(0, 0) }],
      script: [
        { t: 0, do: 'rise', creature: 'pyrefang' },
        { t: 1.2, who: 0, do: 'attack', creature: 'pyrefang' },
        { t: 2, who: 0, do: 'attack', creature: 'pyrefang' },
      ],
    },
    keep: 4,
    takes: [
      { t: 1.52, ev: -0.5, view: south.view([1.8, -14.6, 1.5], [1.6, 0, 3.9], 46) },
      { t: 1.57, ev: -0.4, view: south.view([1.8, -14.6, 1.5], [1.6, 0, 3.9], 46) },
      { t: 1.75, view: south.view([4.2, -14.2, 1.2], [1.8, 0, 3.9], 46) },
      { t: 2.35, view: south.view([1.8, -14.6, 1.5], [1.6, 0, 3.9], 46) },
      { t: 2.5, view: south.view([4.2, -14.2, 1.2], [1.8, 0, 3.7], 44) },
      { t: 2.8, view: south.view([4.2, -14.2, 1.2], [1.8, 0, 3.9], 46) },
    ],
  },
  {
    id: 'voidmaul-rises',
    family: 'creature',
    about:
      'The Voidmaul tears its way up through its ring, at the elbow of the top lane of the Star Orchard. Dain, beside it, gives its size.',
    scene: {
      place: 'orchard',
      shadow: 22,
      cast: [{ who: 'dain', at: north.at(7.4, -6.4), face: north.at(0, 0) }],
      script: [{ t: 0, do: 'rise', creature: 'voidmaul' }],
    },
    keep: 4,
    takes: each(
      [0.95, 1.12, 2.35, 2.5, 2.55, 2.6, 2.65, 2.7],
      [north.view([1, -17, 1.2], [1.2, 0, 4.9], 45)],
    ),
  },
];

// ----------------------------------------------------------------- modes

const point = frame([0, 0], OVER_SHOULDER);
const across = (cast) =>
  cast.map(([who, at, face], i) => ({
    who,
    team: i % 2,
    at: point.at(...at),
    face: point.at(...face),
  }));

const modes = [
  {
    id: 'hold-the-points',
    family: 'mode',
    about:
      'Hold the Points, one of the games of the Thornfray: four against four on the small round planet. The blue side holds the point, the red side is taking it.',
    scene: {
      place: 'planet',
      game: 'points',
      region: 'ruins',
      on: 'point:1',
      turn: 60,
      shadow: 16,
      points: [
        [1, null, 0],
        [0, 1, 0.45],
        [0, null, 0],
      ],
      cast: across([
        ['ashvyn', [-5.6, -2.2], [3, 0]],
        ['korrath', [2.9, 0.2], [-2, -1.2]],
        ['dain', [-1.9, -1.3], [3, 0]],
        ['rhoka', [5.2, -3], [-2, -1.6]],
        ['elowen', [-4.1, 2.2], [5, 2.4]],
        ['sylra', [5.8, 2.4], [-4, 2]],
        ['maera', [-7, 0.8], [3, 0]],
        ['ostrand', [8, 0.4], [-2, -1]],
      ]),
      script: [
        { t: 0, who: 2, do: 'attack', target: 1 },
        { t: 0.05, who: 1, do: 'cast', key: 'Q', at: point.at(-1.9, -1.3) },
        { t: 0.05, who: 3, do: 'attack', target: 2 },
        { t: 0.1, who: 4, do: 'cast', key: 'Q', at: point.at(5.8, 2.4) },
        { t: 0.15, who: 0, do: 'cast', key: 'Q', at: point.at(3, 0) },
        { t: 0.2, who: 5, do: 'cast', key: 'Q', at: point.at(-4.1, 2.2) },
        { t: 0.2, who: 6, do: 'attack', target: 1 },
        { t: 0.3, who: 7, do: 'move', at: point.at(3, -1) },
      ],
    },
    keep: 2,
    takes: each(
      [0.35, 0.45, 0.55, 0.65],
      [point.view([0, -13, 2.2], [0, 2, 2.9], 40), point.view([-3, -12.4, 1.8], [0.4, 2, 3], 42)],
    ),
  },
  {
    id: 'thornfray-stronger',
    family: 'mode',
    about:
      'A champion that took three others down, in Team Takedowns, one of the games of the Thornfray: Ostrand stands over them in a crown of thorns of golden light, as strong as anyone gets.',
    scene: {
      place: 'planet',
      game: 'team_takedowns',
      region: 'ruins',
      on: [80, 0.5, 0.5],
      turn: 90,
      shadow: 14,
      cast: across([
        ['ostrand', [0, 0], [1.2, -8]],
        ['fenn', [-2.9, -2], [0, 0]],
        ['maera', [-4.2, 5.6], [0, 0]],
        ['ashvyn', [3.4, -1.2], [0, 0]],
        ['sylra', [5, 6.4], [0, 0]],
        ['nisk', [0.6, -3.4], [0, 0]],
      ]).map((a, i) => ({ ...a, stature: [4.5, 0, 0.5, 0, 2, 0][i] })),
      script: [
        { t: 0.1, who: 1, do: 'fall' },
        { t: 0.2, who: 3, do: 'fall' },
        { t: 0.3, who: 5, do: 'fall' },
        { t: 1.6, who: 0, do: 'grow', steps: 5 },
      ],
    },
    keep: 0,
    takes: each(
      [2.4],
      [
        point.view([3.8, -8.6, 2.6], [0, 0, 1.7], 45),
        point.view([3.2, -9.8, 2.4], [0.2, 0, 1.9], 42),
        point.view([4.6, -8.8, 3.2], [0.1, 0, 1.7], 43),
        point.view([-3.4, -9, 2.4], [0, 0, 1.8], 44),
        point.view([1.6, -10.8, 2.2], [0, 0, 2], 40),
        point.view([3, -9, 4], [0.1, -0.2, 1.6], 42),
      ],
    ),
  },
  {
    id: 'team-takedowns',
    family: 'mode',
    about:
      'Team Takedowns, one of the games of the Thornfray: four against four, about to meet in the ruins of the small round planet.',
    scene: {
      place: 'planet',
      game: 'team_takedowns',
      region: 'ruins',
      on: [80, 0.5, 0.5],
      turn: 90,
      shadow: 16,
      cast: across([
        ['dain', [-3.6, -1], [0, -1]],
        ['korrath', [4.6, 0.6], [0, 0.2]],
        ['ashvyn', [-6, 0.2], [0, 0]],
        ['rhoka', [4.2, -2.6], [0, -2.4]],
        ['elowen', [-8, -0.6], [0, -0.6]],
        ['ysmer', [6.7, -0.8], [0, -0.8]],
        ['maera', [-6.6, -3.2], [0, -2.6]],
        ['sylra', [9.2, 0.4], [0, 0.4]],
      ]),
      script: [
        { t: 0, who: 0, do: 'move', at: point.at(1, -1) },
        { t: 0, who: 1, do: 'move', at: point.at(-1, 0.4) },
        { t: 0, who: 2, do: 'move', at: point.at(1, 0) },
        { t: 0, who: 3, do: 'move', at: point.at(-1, -2.4) },
        { t: 0, who: 4, do: 'move', at: point.at(1, -0.6) },
        { t: 0, who: 5, do: 'move', at: point.at(-1, -0.8) },
        { t: 0, who: 6, do: 'move', at: point.at(1, -2.6) },
        { t: 0, who: 7, do: 'move', at: point.at(-1, 1) },
      ],
    },
    keep: 1,
    takes: each(
      [0.3, 0.45, 0.6],
      [point.view([0, -13, 1.2], [0, 2, 2.6], 42), point.view([0.4, -11.8, 0.7], [0, 2, 2.9], 48)],
    ),
  },
];

// ----------------------------------------------------------------- films

const films = [
  {
    id: 'ashvyn-looses',
    family: 'body',
    about:
      'Ashvyn shoots on the plaza of the Star Orchard: an arrow, then the fan of Shadow Volley, then more arrows, one of them loosed by a violet shade of himself.',
    scene: {
      place: 'orchard',
      shadow: 12,
      cast: [
        { who: 'ashvyn', at: plaza.at(0, 0), face: plaza.at(6, -5) },
        { who: 'torv', team: 1, at: plaza.at(5.8, -4.8) },
      ],
      script: [
        { t: 0.05, who: 0, do: 'attack', target: 1 },
        { t: 0.75, who: 0, do: 'cast', key: 'Q', at: plaza.at(5.8, -4.8) },
        { t: 1.25, who: 0, do: 'attack', target: 1 },
        { t: 2.1, who: 0, do: 'cast', key: 'E', at: plaza.at(5.8, -4.8) },
        { t: 2.6, who: 0, do: 'attack', target: 1 },
      ],
    },
    takes: [],
    clip: {
      from: 0.2,
      seconds: 4.4,
      path: [
        { t: 0.2, view: plaza.view([2.6, -4.4, 2.5], [0.9, 0, 3], 38, 0.014, [0, 0, 3]) },
        { t: 4.6, view: plaza.view([1.4, -5.8, 2.1], [1, 0, 2.8], 38, 0.014, [0, 0, 3]) },
      ],
    },
  },
  {
    id: 'voidmaul-tears-through',
    family: 'creature',
    about:
      'The Voidmaul rises: the ring of the top lane of the Star Orchard cracks open, light pours up through it, and the beast climbs out beside Dain.',
    scene: {
      place: 'orchard',
      shadow: 22,
      cast: [{ who: 'dain', at: north.at(7.4, -6.4), face: north.at(0, 0) }],
      script: [{ t: 0, do: 'rise', creature: 'voidmaul' }],
    },
    takes: [],
    clip: {
      from: 0.55,
      seconds: 4.2,
      path: [
        { t: 0.55, view: north.view([2.6, -15.5, 0.9], [1, 0, 3.9], 46) },
        { t: 2.6, view: north.view([1, -17, 1.2], [1.2, 0, 4.9], 46) },
        { t: 4.75, view: north.view([-2.4, -17.6, 1.6], [1, 0, 4.9], 46) },
      ],
    },
  },
  {
    id: 'night-takes-the-lake',
    family: 'map',
    about:
      'Night falls over the small round planet of the battle royale, sped up: the edge of the light runs across a lake and its bridge, past Ysmer and her lantern.',
    scene: {
      place: 'planet',
      on: LAKE,
      dusk: { at: lake.at(2, 14), from: 29, to: 14, seconds: 6 },
      cast: [{ who: 'ysmer', at: lake.at(-1.6, -13.4), face: lake.at(6, -2) }],
    },
    takes: [],
    clip: {
      from: 0,
      seconds: 6,
      path: [
        { t: 0, view: lake.view([3, -27, 9.5], [0.4, -5, 0.4], 38) },
        { t: 6, view: lake.view([0.4, -29, 11.5], [0.8, -4.4, 0.2], 38) },
      ],
    },
  },
];

// ----------------------------------------------------------------- snow

// By a drift of the west lane, the forest under snow behind it.
const drift = frame([58.9, 162.6], [1, -1]);
const BEHIND_LENS = drift.at(-0.5, -10.5);

// The middle of the mid lane, seen from beside it: blue comes from the left.
const midway = frame([114.5, 114.5], [-1, -1]);

// The violet side's first tower of mid, seen from the middle of the lane, and
// the chest of who steps into its reach.
const underTower = frame([127, 128], [1, 1]);
const CHEST = [-1.2, -8.6, 1.7];

const snow = [
  {
    id: 'opening-march',
    family: 'change',
    about:
      'The Opening march of a 5v5 on the Star Orchard: Ashvyn and Sylra run at each other over the middle of the map, their first minions at their heels.',
    scene: {
      place: 'orchard',
      shadow: 16,
      snow: true,
      waves: true,
      // The match's own clock: the first waves are about to meet.
      settle: 26,
      cast: [
        { who: 'ashvyn', at: midway.at(8, -4), face: midway.at(8, -12) },
        { who: 'sylra', team: 1, at: midway.at(8, 0), face: midway.at(8, 12) },
      ],
      // Set down past the snowdrifts, so neither carries a snowball. Sylra comes
      // on a slant toward the lens: her face is seen under the hat.
      script: [
        { t: 0.1, who: 1, do: 'place', at: midway.at(4.1, -14.3) },
        { t: 0.1, who: 1, do: 'move', at: midway.at(-6.7, 4.8) },
        { t: 1.2, who: 0, do: 'place', at: midway.at(-1.4, 4.4) },
        { t: 1.2, who: 0, do: 'move', at: midway.at(-1.4, -10) },
      ],
    },
    keep: 1,
    takes: [
      { t: 2, ev: 0.35, view: midway.view([-8.6, -2.6, 1], [0, -2.5, 2.15], 46) },
      { t: 1.95, ev: 0.35, view: midway.view([-8.6, -2.4, 0.9], [0, -2.6, 2.2], 45) },
      { t: 2, ev: 0.35, view: midway.view([-8.7, -1.8, 0.8], [0, -2.6, 2.25], 46) },
      { t: 2, ev: 0.35, view: midway.view([-8.4, -3.2, 1.2], [0, -2.4, 2.1], 46) },
      { t: 2.05, ev: 0.35, view: midway.view([-8.6, -2.2, 0.9], [0, -2.5, 2.2], 45) },
    ],
  },
  {
    id: 'tower-aim',
    family: 'change',
    about:
      'The Tower aim of a 5v5 on the Star Orchard: an enemy tower gathers its shot, its line on the chest of Sylra, who has just stepped over the red edge of its reach.',
    scene: {
      place: 'orchard',
      shadow: 18,
      snow: true,
      // Seen by Sylra's own team, with the warnings Sylra gets.
      viewer: 0,
      self: 0,
      cast: [{ who: 'sylra', team: 0, at: underTower.at(0, -30), face: underTower.at(0, -40) }],
      // Clear of the drift beside the ring: a snowball would hang overhead.
      script: [
        { t: 0.1, who: 0, do: 'place', at: underTower.at(-2.4, -9.6) },
        { t: 0.1, who: 0, do: 'face', at: underTower.at(3, -7) },
        { t: 0.8, who: 0, do: 'move', at: underTower.at(3, -7) },
      ],
    },
    keep: 0,
    // The line beats: between two pulses it is glass, not paint.
    takes: [
      { t: 1.25, view: underTower.view([5, -16, 2.2], [0, -4.4, 3.5], 49, 0.09, CHEST) },
      { t: 1.25, view: underTower.view([3.6, -17.4, 3], [0, -4.4, 3.8], 46, 0.09, CHEST) },
      { t: 1.25, view: underTower.view([6, -17.4, 3.8], [0, -4.4, 3.5], 46, 0.09, CHEST) },
      { t: 1.25, view: underTower.view([3, -18.6, 5], [0.4, -4.4, 3.2], 43, 0.09, CHEST) },
    ],
  },
  {
    id: 'snow-drift',
    family: 'change',
    about:
      'Snow on the Star Orchard, the 5v5 map: Sylra raises a hand to the snowball circling her, beside a full snowdrift, the forest white behind.',
    scene: {
      place: 'orchard',
      shadow: 14,
      snow: true,
      // She takes her ball from the drift before this one, which stays full.
      cast: [{ who: 'sylra', at: [52.8, 150.3], face: BEHIND_LENS }],
      script: [
        { t: 0, who: 0, do: 'place', at: drift.at(2, 0.5) },
        { t: 0.05, who: 0, do: 'face', at: BEHIND_LENS },
        // Her hand goes up; what she calls rises behind the lens.
        { t: 2.85, who: 0, do: 'cast', key: 'R', at: BEHIND_LENS },
      ],
    },
    keep: 0,
    takes: [
      { t: 3.9, ev: 0.2, view: drift.view([0.2, -6.9, 1.6], [0.95, 0, 1.92], 42.5) },
      { t: 3.6, ev: 0.2, view: drift.view([-0.3, -6.9, 2.1], [0.95, 0, 1.88], 42.5) },
    ],
  },
  {
    id: 'snow-bridge',
    family: 'map',
    about:
      'Snow on the Star Orchard, the 5v5 map: Ashvyn on a white bridge, the forest and the blue base under snow ahead.',
    scene: {
      place: 'orchard',
      snow: true,
      cast: [{ who: 'ashvyn', at: [114, 80.8], face: [126, 74] }],
    },
    keep: 0,
    takes: [
      { t: 0.7, view: span.view([0.4, -8, 3.4], [-1.6, 0, 3.6], 44) },
      { t: 0.7, view: span.view([1.8, -7, 4.4], [-1.6, 0, 3.4], 46) },
      { t: 0.7, view: span.view([1.2, -10.5, 5.6], [-2, 0, 3.6], 40) },
    ],
  },
];

// ----------------------------------------------------------------- spells

// Sabran's dead, in the forest by night. `round` puts a spot so far from the
// clearing's middle, `turn` degrees round from the far side.
const round4 = (far, turn) =>
  clearing.at(far * Math.sin((turn * Math.PI) / 180), far * Math.cos((turn * Math.PI) / 180));
const wake = (t, far, turn) => ({ t, who: 0, do: 'raise', at: round4(far, turn) });
const SABRAN_STANDS = { who: 'sabran', at: clearing.at(0, 0), face: clearing.at(0, -6) };

const spells = [
  {
    id: 'sabran-wakes-the-village',
    family: 'spell',
    about:
      'Sabran strikes the ground at night in the forest of the Star Orchard, and the drowned dead climb out all round, the blue shard alight in each chest.',
    scene: {
      place: 'orchard',
      shadow: 14,
      night: 0.45,
      cast: [SABRAN_STANDS],
      script: [
        wake(0.55, 3.4, -100),
        wake(0.65, 3.8, 95),
        { t: 1, who: 0, do: 'cast', key: 'Q', at: clearing.at(-3.4, -4.6) },
        wake(1.05, 4.4, -55),
        wake(1.1, 4.1, 40),
        wake(1.15, 3, 150),
        wake(1.2, 3.3, -150),
        wake(1.3, 3.2, -30),
        wake(1.3, 4, 120),
        wake(1.35, 4.8, 5),
        wake(1.4, 2.8, 65),
      ],
    },
    keep: 1,
    takes: [1.45, 1.6, 1.8].flatMap((t) => [
      { t, ev: 0.2, view: clearing.view([0, -9.5, 7.4], [0, 0, 0.8], 40) },
      { t, ev: 0.2, view: clearing.view([-2.4, -8, 3.6], [0, 0, 1.1], 44, 0.01) },
    ]),
  },
  {
    id: 'sabran-opens-the-barrow',
    family: 'spell',
    about:
      'Sabran opens the barrow: a ring of the ground splits wide, cold light stands out of it and six Mourners climb out all the way round.',
    scene: {
      place: 'orchard',
      shadow: 14,
      night: 0.45,
      cast: [SABRAN_STANDS],
      script: [
        { t: 0, who: 0, do: 'cast', key: 'R', at: clearing.at(0, 0) },
        // The staff is up for 0.55 s; the dead wake once the ground is open.
        wake(0.6, 3.5, 20),
        wake(0.6, 3.5, 80),
        wake(0.65, 3.5, 140),
        wake(0.65, 3.5, 200),
        wake(0.7, 3.5, 260),
        wake(0.7, 3.5, 320),
      ],
    },
    keep: 2,
    takes: [0.77, 0.93, 1.15, 1.95].flatMap((t) => [
      { t, view: clearing.view([0, -10.5, 9.5], [0, 0, 0.6], 40) },
      { t, view: clearing.view([-1.6, -10, 4.6], [0, 0, 1.2], 46) },
    ]),
  },
];

// ------------------------------------------------------------ the Stillward

const sigils = [
  {
    id: 'stillward-volley',
    family: 'spell',
    about:
      'The Stillward, a sigil: Dain stands under a dome of green glass. The lance of Elowen has just broken on its edge, and the arrow of Ashvyn is on its way.',
    scene: {
      place: 'orchard',
      shadow: 16,
      snow: true,
      cast: [
        { who: 'dain', at: midway.at(0, 0), face: midway.at(4, -7) },
        { who: 'ashvyn', team: 1, at: midway.at(5, 3.8), face: midway.at(0, 0) },
        { who: 'elowen', team: 1, at: midway.at(6.9, -2), face: midway.at(0, 0) },
      ],
      script: [
        { t: 0.35, who: 0, do: 'dome' },
        { t: 0.4, who: 2, do: 'cast', key: 'Q', at: midway.at(0, 0) },
        { t: 0.45, who: 1, do: 'attack', target: 0 },
      ],
    },
    keep: 1,
    takes: each([0.57, 0.6, 0.63], [midway.view([1.7, -10.5, 2.95], [2.85, 0, 1.8], 44)], {
      ev: 0.2,
    }),
  },
  {
    id: 'stillward-holds',
    family: 'spell',
    about:
      'The Stillward, a sigil: a lance flies at Dain, a dome of green glass snaps up around him, and the lance and the arrows after it break on its edge.',
    scene: {
      place: 'orchard',
      shadow: 16,
      snow: true,
      cast: [
        { who: 'dain', at: midway.at(0, 0), face: midway.at(4, -7) },
        { who: 'ashvyn', team: 1, at: midway.at(5, 3.8), face: midway.at(0, 0) },
        { who: 'elowen', team: 1, at: midway.at(6.9, -2), face: midway.at(0, 0) },
      ],
      script: [
        { t: 0.4, who: 2, do: 'cast', key: 'Q', at: midway.at(0, 0) },
        { t: 0.35, who: 0, do: 'dome' },
        { t: 0.45, who: 1, do: 'attack', target: 0 },
        { t: 1.05, who: 2, do: 'attack', target: 0 },
        // The dome is gone, and this one lands.
        { t: 2.7, who: 1, do: 'cast', key: 'E', at: midway.at(0, 0) },
      ],
    },
    takes: [],
    size: [1280, 720],
    clip: {
      from: 0.1,
      seconds: 4,
      fps: 24,
      path: [
        { t: 0.1, view: midway.view([1.8, -10.8, 3], [2.9, 0, 1.8], 45) },
        { t: 4.1, view: midway.view([1, -9.8, 2.7], [2.7, 0, 1.8], 45) },
      ],
    },
  },
  {
    id: 'stillward',
    family: 'spell',
    about:
      'The Stillward, a sigil: Sylra stands under a dome of green glass, and the arrow from Ashvyn breaks on its edge, and the shot from Ysmer is on its way.',
    scene: {
      place: 'orchard',
      shadow: 16,
      snow: true,
      cast: [
        { who: 'sylra', at: midway.at(0, 0), face: midway.at(1, -12) },
        { who: 'ashvyn', team: 1, at: midway.at(5.6, -3.4), face: midway.at(0, 0) },
        // Its shot leaves later: it is in the air when the first breaks.
        { who: 'ysmer', team: 1, at: midway.at(-5.6, -2.6), face: midway.at(0, 0) },
      ],
      script: [
        { t: 0.05, who: 0, do: 'dome' },
        { t: 0, who: 1, do: 'attack', target: 0 },
        { t: 0.16, who: 2, do: 'attack', target: 0 },
      ],
    },
    keep: 6,
    takes: each(
      [0.5, 0.55, 0.6, 0.65],
      [
        midway.view([0.4, -14.2, 3.4], [0.1, 0, 1.7], 42),
        midway.view([1.6, -13.6, 5.2], [0, 0, 1.5], 42),
        // The match's own height.
        midway.view([0, -11, 17], [0, 0, 0.5], 40),
      ],
      { ev: 0.2 },
    ),
  },
];

export const SHOTS = [
  ...places,
  ...snow,
  ...sigils,
  ...bodies,
  ...creatures,
  ...modes,
  ...films,
  ...spells,
];
