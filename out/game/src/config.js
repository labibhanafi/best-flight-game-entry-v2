// Ember Isles — Sunset Mail Run: world constants, mission definitions and terrain math.
// One clear job: pure data + pure functions. No DOM, no three.js here, so the flight
// model and the autopilot can be tested headlessly in Node.
// Units: metres, seconds, metres-per-second. Headings in radians, 0 = north (-z),
// PI/2 = east (+x). Altitudes are metres above sea level (sea y = 0).

export const SEA_LEVEL = 0;
export const STALL_SPEED = 22;
export const MAX_SPEED = 88;
export const CRUISE_SPEED = 55;
export const APPROACH_SPEED = 40;
export const FUEL_BURN_FULL = 0.25; // % fuel per second at full throttle
export const RING_RADIUS = 26;
export const RING_SCORE = 100;
export const RING_CENTER_BONUS = 25;
export const CHECKPOINT_SCORE = 150;
export const LANDING_SCORE = 200;
export const SOFT_TOUCHDOWN_BONUS = 100;

/** Smoothstep helper. */
export function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Deterministic value-noise in [-1, 1] from integer lattice coords (no RNG needed). */
export function hashNoise(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = (h ^ (h >> 16)) >>> 0;
  return h / 2147483647 - 1;
}

export function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const s = (a, b, t) => a + (b - a) * (t * t * (3 - 2 * t));
  const n00 = hashNoise(ix, iz);
  const n10 = hashNoise(ix + 1, iz);
  const n01 = hashNoise(ix, iz + 1);
  const n11 = hashNoise(ix + 1, iz + 1);
  return s(s(n00, n10, fx), s(n01, n11, fx), fz);
}

/** Island bump: smooth radial hill, 1 at centre, 0 outside radius. */
function islandBump(x, z, cx, cz, radius, height) {
  const d = Math.hypot(x - cx, z - cz) / radius;
  if (d >= 1) return 0;
  return height * (Math.cos(d * Math.PI) * 0.5 + 0.5);
}

/**
 * Terrain height at (x, z). Shared by the renderer and the flight model so the
 * plane can never clip through a hill the player sees. Main island + volcano cone
 * + Paloma island + Gull Rock + rolling noise. Runway pads are flattened by
 * flattenNearRunway below.
 */
export function terrainHeight(x, z) {
  let h = 0;
  // Main island: broad rolling mass.
  h += islandBump(x, z, 0, 0, 980, 95);
  // Volcano cone on the west flank: steep, tall.
  const vd = Math.hypot(x + 380, z + 260) / 330;
  if (vd < 1) h += 285 * Math.pow(1 - vd, 1.6);
  // Paloma island to the south-east.
  h += islandBump(x, z, 2900, 1150, 420, 55);
  // Gull Rock islet to the south-west.
  h += islandBump(x, z, -1650, 950, 170, 34);
  // Rolling hills on the main island only.
  const onMain = Math.hypot(x, z) < 980;
  if (onMain) h += 14 * valueNoise(x * 0.004 + 7, z * 0.004 - 3) + 8;
  // Beaches: pull the rim down toward the sea.
  const rim = Math.hypot(x, z);
  if (rim > 820 && rim < 980) h *= smoothstep(980, 820, rim) * 0.55 + 0.45;
  return Math.max(0, h);
}

export const RUNWAYS = {
  ember: {
    id: 'ember', name: 'Ember Strip', cx: 150, cz: 420, altitude: 7,
    length: 460, width: 28, heading: Math.PI * 1.5, // land heading west (-x), into the sunset
    town: 'Ember Town',
  },
  paloma: {
    id: 'paloma', name: 'Paloma Strip', cx: 2900, cz: 1150, altitude: 6,
    length: 320, width: 24, heading: Math.PI * 1.5, town: 'Paloma Village',
  },
};

/** Flatten terrain under each runway pad so the strip sits level. */
export function runwayGroundHeight(x, z) {
  for (const r of Object.values(RUNWAYS)) {
    const dx = x - r.cx;
    const dz = z - r.cz;
    const along = dx * Math.sin(r.heading) - dz * Math.cos(r.heading);
    const across = dx * Math.cos(r.heading) + dz * Math.sin(r.heading);
    // Wide pad: the strip, its overrun and its shoulders all sit level, so a
    // plane that floats a little long or wide meets flat grass, not a hillside.
    if (Math.abs(along) < r.length / 2 + 100 && Math.abs(across) < r.width / 2 + 100) return r.altitude;
  }
  return terrainHeight(x, z);
}

/** Is (x, z) over the given runway's paved strip? */
export function overRunway(x, z, runway) {
  const dx = x - runway.cx;
  const dz = z - runway.cz;
  const along = dx * Math.sin(runway.heading) - dz * Math.cos(runway.heading);
  const across = dx * Math.cos(runway.heading) + dz * Math.sin(runway.heading);
  return Math.abs(along) < runway.length / 2 && Math.abs(across) < runway.width / 2;
}

/** Distance along the runway axis from its centre (positive = past the threshold). */
export function runwayAlong(x, z, runway) {
  const dx = x - runway.cx;
  const dz = z - runway.cz;
  return dx * Math.sin(runway.heading) - dz * Math.cos(runway.heading);
}

/** Distance across the runway axis from its centre (positive = right of heading). */
export function runwayAcross(x, z, runway) {
  const dx = x - runway.cx;
  const dz = z - runway.cz;
  return dx * Math.cos(runway.heading) + dz * Math.sin(runway.heading);
}

export const ISLANDS = [
  { name: 'Ember Isle', cx: 0, cz: 0, radius: 980 },
  { name: 'Paloma Isle', cx: 2900, cz: 1150, radius: 420 },
  { name: 'Gull Rock', cx: -1650, cz: 950, radius: 170 },
];

export const VOLCANO = { x: -380, z: -260, height: 285, radius: 330 };
export const LIGHTHOUSE = { x: 720, z: -470, height: 42 };
export const TOWN = { cx: 260, cz: 290, houses: 42, spread: 190 };

/** Ring course for Ring Run / Storm / Night: a loop east -> town -> volcano -> final.
 *  Altitudes descend gently leg by leg (never more than ~40 m between neighbours)
 *  and every ring clears the local terrain by 40 m or more, so the autopilot can
 *  actually fly the course instead of diving at it. */
export const RING_COURSE = [
  [1100, 260, 420], [750, 235, 640], [400, 215, 560], [100, 210, 250],
  [-250, 230, -80], [-200, 260, -600], [-700, 280, -700], [-350, 240, -850],
  [0, 210, -750], [500, 190, -500], [950, 150, -100],
];
// Final-approach ring sits on the approach, 770 m east of Ember threshold — high
// enough (120 m) that the descent from the previous ring is gentle.
export const FINAL_RING = [1150, 120, 420];

export const SURVEY_POINTS = [
  { x: -380, z: -260, altMin: 360, altMax: 460, label: 'Volcano crater' },
  { x: 720, z: -470, altMin: 150, altMax: 260, label: 'Lighthouse point' },
  { x: -1650, z: 950, altMin: 120, altMax: 220, label: 'Gull Rock' },
  { x: 2900, z: 1150, altMin: 140, altMax: 240, label: 'Paloma ridge' },
];

/**
 * The five missions. Each: id, name, briefing, goals in order.
 * Goal kinds: 'ring' (fly through), 'checkpoint' (hold altitude band 2 s),
 * 'land' (touch down on runway), 'takeoff' (get airborne after a landing).
 */
export const MISSIONS = [
  {
    id: 0, name: 'Ring Run', tagline: 'Thread 12 sky rings, then bring her home at sunset.',
    fuel: 100, wind: 2, rain: false, night: false, timeLimit: 0,
    goals: [
      ...RING_COURSE.map((r, i) => ({ kind: 'ring', x: r[0], y: r[1], z: r[2], label: `Ring ${i + 1}` })),
      { kind: 'ring', x: FINAL_RING[0], y: FINAL_RING[1], z: FINAL_RING[2], label: 'Final ring' },
      { kind: 'land', runway: 'ember', label: 'Land on Ember Strip' },
    ],
  },
  {
    id: 1, name: 'Island Hop', tagline: 'Mail to Paloma, touch down, race home. Two landings, one tank.',
    fuel: 100, wind: 4, rain: false, night: false, timeLimit: 0,
    goals: [
      { kind: 'land', runway: 'paloma', label: 'Land on Paloma Strip' },
      { kind: 'takeoff', label: 'Take off again' },
      { kind: 'land', runway: 'ember', label: 'Land on Ember Strip' },
    ],
  },
  {
    id: 2, name: 'Volcano Survey', tagline: 'Photograph four landmarks from the right altitude, then land.',
    fuel: 100, wind: 3, rain: false, night: false, timeLimit: 0,
    goals: [
      ...SURVEY_POINTS.map((p) => ({
        kind: 'checkpoint', x: p.x, y: p.altMin + 25, z: p.z,
        altMin: p.altMin, altMax: p.altMax, label: p.label,
      })),
      { kind: 'land', runway: 'ember', label: 'Land on Ember Strip' },
    ],
  },
  {
    id: 3, name: 'Storm Courier', tagline: 'Nine rings in a gale, rain on the windscreen, seven-minute clock.',
    fuel: 100, wind: 9, rain: true, night: false, timeLimit: 420,
    goals: [
      ...RING_COURSE.slice(0, 8).map((r, i) => ({ kind: 'ring', x: r[0], y: r[1], z: r[2], label: `Ring ${i + 1}` })),
      { kind: 'ring', x: FINAL_RING[0], y: FINAL_RING[1], z: FINAL_RING[2], label: 'Final ring' },
      { kind: 'land', runway: 'ember', label: 'Land on Ember Strip' },
    ],
  },
  {
    id: 4, name: 'Night Mail', tagline: 'Dusk run: lit rings, lit runway, one careful landing in the dark.',
    fuel: 100, wind: 3, rain: false, night: true, timeLimit: 0,
    goals: [
      ...RING_COURSE.slice(0, 5).map((r, i) => ({ kind: 'ring', x: r[0], y: r[1], z: r[2], label: `Ring ${i + 1}` })),
      { kind: 'ring', x: FINAL_RING[0], y: FINAL_RING[1], z: FINAL_RING[2], label: 'Final ring' },
      { kind: 'land', runway: 'ember', label: 'Land on Ember Strip' },
    ],
  },
];

/** Spawn: east of Ember Isle, 300 m up, heading west into the sunset. */
export const SPAWN = { x: 1500, y: 300, z: 420, heading: Math.PI * 1.5, speed: 52 };

/** Sun direction: low in the west (-x), golden hour. */
export const SUN = { azimuth: Math.PI * 1.5, elevation: 0.14 };
