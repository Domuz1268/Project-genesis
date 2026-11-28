// Pure deterministic terrain heightmap & multi-continent planetary math for PROJECT GENESIS.
// Vast 1120m-wide planetary ocean with 3 major continents + outer atolls, plus 220m Primordial Soup Microcosm at y = 210m.

export const WATER_LEVEL = 0;
export const WORLD_RADIUS = 560;
export const MAIN_ISLAND_RADIUS = 128;
export const PETRI_Y = 210;
export const PETRI_RADIUS = 110;

export const CONTINENT_ANCHORS = {
  centralVolcanic: { x: 16, z: -22, label: 'Primeval Volcanic Continent' },
  westernJungle: { x: -245, z: 45, label: 'Western Emerald Jungle Continent' },
  easternBasalt: { x: 255, z: -35, label: 'Eastern Basalt Highland Continent' },
  coralEmergence: { x: 26, z: 152, label: 'Sunlit Coral Shelf' },
  abyssalTrench: { x: 0, z: -365, label: 'Northern Abyssal Trench' },
} as const;

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise2(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2(x: number, z: number): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 5; i++) {
    val += amp * (smoothNoise2(x * freq, z * freq) * 2 - 1);
    freq *= 2.04;
    amp *= 0.48;
  }
  return val;
}

export function ridgedFbm2(x: number, z: number): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    const n = 1 - Math.abs(smoothNoise2(x * freq, z * freq) * 2 - 1);
    val += amp * n * n;
    freq *= 2.08;
    amp *= 0.48;
  }
  return val;
}

function islandMound(
  x: number,
  z: number,
  cx: number,
  cz: number,
  radius: number,
  peak: number,
  exp = 1.35
): number {
  const d = Math.hypot(x - cx, z - cz);
  const t = Math.max(0, 1 - d / radius);
  if (t <= 0) return 0;
  return Math.pow(t, exp) * peak + fbm2(x * 0.04, z * 0.04) * 2.4 * t;
}

function continentShelf(
  x: number,
  z: number,
  cx: number,
  cz: number,
  radius: number,
  basePlateau: number,
  ridgePeak: number
): number {
  const dx = x - cx;
  const dz = z - cz;
  const d = Math.hypot(dx, dz);
  const ang = Math.atan2(dz, dx);
  const coastNoise =
    Math.sin(ang * 3 + cx * 0.02) * (radius * 0.1) +
    Math.cos(ang * 5 - cz * 0.03) * (radius * 0.06) +
    fbm2(x * 0.018, z * 0.018) * (radius * 0.11);
  const effRadius = radius + coastNoise;
  if (d >= effRadius) return 0;

  const t = 1 - d / effRadius;
  const shelfLift = Math.pow(t, 0.72) * basePlateau + 14.5 * Math.pow(t, 0.42);
  const crest = Math.pow(t, 1.55) * ridgePeak + ridgedFbm2(x * 0.032, z * 0.032) * 8.5 * t;
  return shelfLift + crest + fbm2(x * 0.03, z * 0.03) * 2.0 * t;
}

/**
 * Returns terrain floor height at world (x, z).
 * - Central Primeval Volcanic Continent: r < ~128m with sweeping beaches, jungle plateau & 62m volcanic caldera spire.
 * - Western Emerald Jungle Continent around (-245, 45), ~105m radius with lush river valleys & terraces.
 * - Eastern Basalt Highland Continent around (255, -35), ~100m radius with obsidian plateaus & ridges.
 * - 4 distinct outer reef atolls plus sunlit coral shelves (-2.2m to -16m) and deep abyssal trenches (-44m).
 */
export function groundHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const angle = Math.atan2(z, x);

  const coastRipple =
    Math.sin(angle * 3 + 0.65) * 14.5 +
    Math.cos(angle * 5 - 1.1) * 7.8 +
    fbm2(x * 0.018, z * 0.018) * 13.5;

  const islandRadius = MAIN_ISLAND_RADIUS + coastRipple;

  // Massive Volcanic Caldera Spire at (16, -22)
  const peakDist = Math.hypot(x - 16, z + 22);
  const spire = Math.max(0, 1 - peakDist / 76);
  const calderaRim = Math.exp(-Math.pow((peakDist - 14) / 7, 2)) * 5.2;
  const calderaCup = Math.exp(-Math.pow(peakDist / 11, 2)) * 8.5;
  const volcanicHeight =
    Math.pow(spire, 1.55) * 54.0 +
    ridgedFbm2(x * 0.042, z * 0.042) * 11.5 * spire +
    calderaRim -
    calderaCup;

  // Western Jade Terrace on central island (-48, 30)
  const ridgeDist = Math.hypot(x + 48, z - 30);
  const ridge = Math.max(0, 1 - ridgeDist / 62);
  const ridgeHeight = Math.pow(ridge, 1.35) * 24.5 + fbm2(x * 0.032, z * 0.032) * 4.2 * ridge;
  const southRidge = islandMound(x, z, 34, 62, 46, 14.0, 1.3);

  // Two Expansive Outer Continents + 4 Reef Atolls
  const westContinent = continentShelf(x, z, -245, 45, 98, 9.5, 22.0);
  const eastContinent = continentShelf(x, z, 255, -35, 94, 11.0, 26.5);
  const outerIslets =
    islandMound(x, z, 168, 178, 42, 20.0, 1.35) + // Southeastern Palm Cay
    islandMound(x, z, -168, -172, 40, 24.5, 1.4) + // Northwestern Basalt Crag
    islandMound(x, z, 148, -198, 36, 17.5, 1.3) + // Northeastern Reef Cay
    islandMound(x, z, -14, 248, 36, 15.5, 1.35); // Southern Outpost Atoll

  let h: number;
  if (r < islandRadius) {
    const t = 1 - r / islandRadius;
    const beachSlope = Math.pow(t, 0.68) * 7.2;
    h = beachSlope + volcanicHeight + ridgeHeight + southRidge + fbm2(x * 0.035, z * 0.035) * 1.8;
  } else {
    const out = r - islandRadius;
    const shelf = -2.2 - Math.min(13.5, out * 0.085);
    const trenchDrop = out > 210 ? -Math.min(26, (out - 210) * 0.24) : 0;

    // Expansive sunlit reef canyon around ocean emergence (26, 152)
    const canyonMask = Math.exp(-Math.pow((x - 26) / 52, 2) - Math.pow((z - 152) / 48, 2));
    const reefUndulation = fbm2(x * 0.025, z * 0.025) * 3.8 + ridgedFbm2(x * 0.042, z * 0.042) * 1.8;

    h = shelf + trenchDrop + reefUndulation + westContinent + eastContinent + outerIslets - canyonMask * 4.8;
  }

  return Math.max(-44, Math.min(62, h));
}

export function surfaceNormalAt(x: number, z: number): { nx: number; ny: number; nz: number } {
  const eps = 1.0;
  const hL = groundHeightAt(x - eps, z);
  const hR = groundHeightAt(x + eps, z);
  const hD = groundHeightAt(x, z - eps);
  const hU = groundHeightAt(x, z + eps);
  const dx = (hR - hL) / (2 * eps);
  const dz = (hU - hD) / (2 * eps);
  const len = Math.hypot(-dx, 1, -dz);
  return { nx: -dx / len, ny: 1 / len, nz: -dz / len };
}
