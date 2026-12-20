// Seeded procedural arctic fjord: a meandering water channel between snow
// mountains, islands, a glacier tongue, a village shore and a flat airstrip.
// Pure functions of (x, z) so physics and rendering always agree.

export const RUNWAY = { x: 820, z: 0, elev: 18, length: 940, width: 46 };
export const WATER_Y = 0;

function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0; h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
export function fbm(x, z, oct = 4) {
  let v = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += amp * vnoise(x * f, z * f); f *= 2.03; amp *= 0.5; }
  return v; // ~0..1
}
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// The fjord channel centreline: x as a function of z (north is -z).
export function channelX(z) {
  return 420 * Math.sin(z * 0.00055) + 180 * Math.sin(z * 0.0013 + 1.7);
}

const ISLANDS = [
  { x: channelX(-1500) + 40, z: -1500, r: 300, amp: 95 },   // lighthouse island
  { x: channelX(-3100) - 120, z: -3100, r: 380, amp: 130 },
  { x: channelX(-4600) + 90, z: -4600, r: 460, amp: 170 },
  { x: channelX(1900) - 60, z: 1900, r: 340, amp: 80 },
  { x: channelX(-5800), z: -5800, r: 520, amp: 210 },
];
export const LIGHTHOUSE = { x: ISLANDS[0].x + 60, z: ISLANDS[0].z - 40 };

export function terrainHeight(x, z) {
  const d = Math.abs(x - channelX(z));
  const rise = Math.pow(smoothstep(360, 2500, d), 1.3);
  const ridge = 0.62 + 0.75 * fbm(x * 0.0011 + 7.3, z * 0.0011 - 2.1, 3);
  let h = -30 + rise * 860 * ridge;
  h += smoothstep(280, 760, d) * 55 * fbm(x * 0.004, z * 0.004, 2);
  h += (fbm(x * 0.012, z * 0.012, 2) - 0.5) * 7 * smoothstep(200, 600, d);
  // Glacier tongue spilling from the east range toward the water.
  const gx = (x - 1750) / 950, gz = (z + 2600) / 620;
  const g = Math.exp(-(gx * gx + gz * gz));
  h = lerp(h, 150 + 190 * smoothstep(900, 2600, x) + 26 * fbm(x * 0.006, z * 0.006, 2), g * 0.88);
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    h += isl.amp * Math.exp(-(dx * dx + dz * dz) / (isl.r * isl.r));
  }
  // Flatten the airstrip bench and the village shore.
  const rx = Math.abs(x - RUNWAY.x), rz = Math.abs(z - RUNWAY.z);
  const bench = 1 - smoothstep(0, 1, Math.max((rx - 120) / 330, (rz - 560) / 380));
  if (bench > 0) h = lerp(h, RUNWAY.elev, Math.pow(bench, 1.4));
  const vx = (x - 640) / 210, vz = (z - 330) / 330;
  const vill = Math.exp(-(vx * vx + vz * vz));
  h = lerp(h, 11, vill * 0.85);
  return h;
}

export function onRunway(x, z, margin = 0) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + margin &&
         Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2 + margin;
}

// Deterministic scatter helper (mulberry32).
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
