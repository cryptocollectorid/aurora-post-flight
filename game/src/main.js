// GLACIER POST — Aurora Run
// A bush-plane flight game over a procedural arctic fjord. Canvas 2D with a
// hand-rolled software-3D polygon renderer: no libraries, no network, no assets.
import { RUNWAY, WATER_Y, channelX, terrainHeight, onRunway, fbm, clamp, lerp, smoothstep, rng, LIGHTHOUSE } from './terrain.js';
import { Sound } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280, H = 800, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize); resize();

const DEG = Math.PI / 180;
const sound = new Sound();
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

// ---------- missions & palettes ----------
const MISSIONS = [
  {
    name: 'Dawn Fjord', sub: 'First light over the water · 6 rings', rings: 6,
    fuel: 100, wind: 2.5, gust: 0.6, aurora: 0.12, stars: 0.25, lights: 0.35,
    skyTop: '#2c4a7c', skyMid: '#7fa6c9', horizon: '#f6c98b', fog: [232, 204, 172],
    sunAz: 42, sunEl: 10, sunCol: '#ffd9a0', sunR: 34, water: [38, 92, 116], waterHi: [240, 190, 130],
    amb: 0.62, diff: 0.55, cloud: 'rgba(255,235,220,', desc: 'Calm dawn delivery run up the fjord.',
  },
  {
    name: 'Glacier Crosswind', sub: 'Dusk gusts off the ice · 8 rings', rings: 8,
    fuel: 92, wind: 9, gust: 5.5, aurora: 0.3, stars: 0.45, lights: 0.8,
    skyTop: '#27406e', skyMid: '#6d7fae', horizon: '#f09a6e', fog: [214, 158, 128],
    sunAz: 318, sunEl: 7, sunCol: '#ffb37e', sunR: 40, water: [30, 70, 102], waterHi: [245, 160, 105],
    amb: 0.55, diff: 0.6, cloud: 'rgba(255,214,196,', desc: 'Crosswind and turbulence past the glacier tongue.',
  },
  {
    name: 'Aurora Night', sub: 'Mail run under the lights · 10 rings', rings: 10,
    fuel: 105, wind: 4, gust: 1.6, aurora: 1, stars: 1, lights: 1,
    skyTop: '#04081a', skyMid: '#0d1e3e', horizon: '#274a63', fog: [26, 46, 68],
    sunAz: 330, sunEl: 23, sunCol: '#e8eef7', sunR: 22, water: [10, 30, 52], waterHi: [120, 200, 190],
    amb: 0.34, diff: 0.34, cloud: 'rgba(140,170,210,', desc: 'Night flight: runway lights, village windows, aurora overhead.',
  },
];

// Master ring route: up the fjord, past the glacier, home to a northbound final.
function ringRoute(count) {
  const cx = z => channelX(z);
  const master = [
    { x: RUNWAY.x - 60, y: 165, z: -1050 },
    { x: cx(-1900) + 120, y: 215, z: -1900 },
    { x: cx(-2900) - 160, y: 285, z: -2900 },
    { x: 1180, y: 360, z: -2600 },              // glacier tongue
    { x: cx(-3900) + 200, y: 330, z: -3900 },
    { x: cx(-5000) - 120, y: 300, z: -5000 },
    { x: cx(-4200) + 760, y: 380, z: -4200 },   // turn for home, east shore
    { x: 1420, y: 330, z: -2400 },
    { x: 1080, y: 240, z: -900 },
    { x: RUNWAY.x, y: 128, z: 1520 },           // final approach gate
  ];
  if (count >= 10) return master;
  const picks = count === 6 ? [0, 1, 3, 6, 8, 9] : [0, 1, 2, 3, 5, 6, 8, 9];
  return picks.map(i => master[i]);
}

// ---------- scenery scatter (seeded, built once) ----------
const houses = [], trees = [], clouds = [], stars = [], boats = [];
{
  const r = rng(20261220);
  const cols = ['#b8433a', '#d9a441', '#e8e2d4', '#7a4a35', '#4f6f7a', '#c96f4a'];
  for (let i = 0; i < 34; i++) {
    const x = 560 + r() * 190, z = 60 + r() * 560;
    houses.push({ x, z, w: 14 + r() * 12, d: 12 + r() * 10, h: 8 + r() * 7, rot: (r() - 0.5) * 0.5, col: cols[i % cols.length], seed: r() });
  }
  for (let i = 0; i < 10; i++) houses.push({ x: RUNWAY.x + 90 + r() * 70, z: -380 + r() * 760, w: 16 + r() * 14, d: 14 + r() * 10, h: 7 + r() * 5, rot: 0, col: cols[(i + 2) % cols.length], seed: r() });
  for (let i = 0; i < 900; i++) {
    const z = -6800 + r() * 9800, side = r() < 0.5 ? -1 : 1;
    const x = channelX(z) + side * (400 + r() * 750);
    const y = terrainHeight(x, z);
    if (y > 4 && y < 210 && !(Math.abs(x - RUNWAY.x) < 190 && Math.abs(z) < 760)) trees.push({ x, y, z, s: 0.8 + r() * 1.1 });
  }
  for (let i = 0; i < 70; i++) clouds.push({ x: (r() - 0.5) * 14000, y: 560 + r() * 420, z: -7000 + r() * 11000, s: 190 + r() * 380, seed: r() * 10 });
  for (let i = 0; i < 420; i++) stars.push({ az: r() * Math.PI * 2, el: Math.asin(r() * 0.96), tw: r() * 7, s: 0.6 + r() * 1.5 });
  boats.push({ z: -2300, sp: 6, off: -80 }, { z: -700, sp: -5, off: 130 }, { z: 1500, sp: 5.5, off: -40 });
}

// ---------- game state ----------
const G = {
  mode: 'menu', // menu | fly | paused | over
  mission: 0, pal: MISSIONS[0], time: 0, menuT: 0,
  cam: 'chase', msg: '', msgT: 0, overTitle: '', overLines: [], finalScore: 0,
  shake: 0, shot: null,
};
const P = {}; // plane
function resetPlane() {
  Object.assign(P, {
    x: RUNWAY.x, y: RUNWAY.elev + 2.2, z: 372,
    heading: 0, pitch: 0, roll: 0, gamma: 0, speed: 0, throttle: 0,
    fuel: G.pal.fuel, onGround: true, vspeed: 0, prop: 0, crashed: false,
    rings: [], ringIdx: 0, score: 0, combo: 0, lastRingT: -99, flightT: 0,
    landed: false, landing: null, stall: false, windX: 0, windZ: 0,
  });
  P.rings = ringRoute(G.pal.rings).map((w, i, arr) => {
    const nxt = arr[i + 1] || { x: RUNWAY.x, y: RUNWAY.elev, z: 200 };
    const prv = arr[i - 1] || { x: RUNWAY.x, y: RUNWAY.elev + 40, z: 372 };
    const dx = nxt.x - prv.x, dz = nxt.z - prv.z, dy = nxt.y - prv.y;
    const len = Math.hypot(dx, dy, dz) || 1;
    return { ...w, nx: dx / len, ny: dy / len, nz: dz / len, r: 30, done: false };
  });
}
function startMission(i) {
  G.mission = i; G.pal = MISSIONS[i]; G.mode = 'fly'; G.cam = 'chase';
  resetPlane();
  say(`${MISSIONS[i].name} — throttle up with W, rotate at 55 kt`, 4.5);
  statusEl.textContent = `${MISSIONS[i].name} started`;
  sound.ensure(); sound.click();
}
function say(text, dur = 3) { G.msg = text; G.msgT = dur; }

// ---------- input ----------
const keys = {};
let mouseSteer = false, mouseX = 0, mouseY = 0;
window.addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true; sound.ensure();
  if (e.repeat) return;
  if (G.mode === 'menu') {
    if (e.code === 'Digit1') startMission(0);
    if (e.code === 'Digit2') startMission(1);
    if (e.code === 'Digit3') startMission(2);
  } else if (G.mode === 'over') {
    if (e.code === 'KeyR' || e.code === 'Enter') startMission(G.mission);
    if (e.code === 'Escape' || e.code === 'KeyQ') { G.mode = 'menu'; }
  } else {
    if (e.code === 'KeyC') { G.cam = G.cam === 'chase' ? 'cockpit' : 'chase'; say(G.cam === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.2); }
    if (e.code === 'KeyP' || e.code === 'Escape') G.mode = G.mode === 'paused' ? 'fly' : 'paused';
    if (e.code === 'KeyR') startMission(G.mission);
    if (e.code === 'KeyQ') G.mode = 'menu';
  }
  if (e.code === 'KeyM') say(sound.toggleMute() ? 'Sound off' : 'Sound on', 1.2);
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
canvas.addEventListener('pointermove', e => { mouseX = e.clientX / W * 2 - 1; mouseY = e.clientY / H * 2 - 1; });
canvas.addEventListener('pointerdown', e => {
  sound.ensure();
  if (G.mode === 'menu') {
    for (const card of menuCards()) {
      if (e.clientX >= card.x && e.clientX <= card.x + card.w && e.clientY >= card.y && e.clientY <= card.y + card.h) { startMission(card.i); return; }
    }
  } else if (G.mode === 'over') startMission(G.mission);
  else mouseSteer = !mouseSteer;
});

// ---------- physics ----------
const STALL = 24; // m/s
function stepPhysics(dt) {
  const pal = G.pal;
  P.flightT += dt;
  // Wind: steady crosswind from the west + gusts.
  const gust = Math.sin(G.time * 0.9) * 0.6 + Math.sin(G.time * 2.7 + 1.3) * 0.4;
  P.windX = pal.wind * (0.8 + 0.45 * gust * pal.gust / 5);
  P.windZ = pal.wind * 0.25 * Math.sin(G.time * 0.5);
  const turb = pal.gust / 5.5;

  // Throttle
  if (keys.KeyW || keys.ShiftLeft || keys.ShiftRight) P.throttle = clamp(P.throttle + dt * 0.55, 0, 1);
  if (keys.KeyS || keys.ControlLeft || keys.ControlRight) P.throttle = clamp(P.throttle - dt * 0.7, 0, 1);
  const engineOn = P.fuel > 0;
  if (engineOn) P.fuel = Math.max(0, P.fuel - dt * (0.10 + P.throttle * 0.62));
  P.prop += dt * (engineOn ? 6 + P.throttle * 55 : Math.max(0, 20 - P.speed));

  // Controls
  let pitchIn = 0, rollIn = 0;
  if (keys.ArrowUp) pitchIn -= 1;        // push: nose down
  if (keys.ArrowDown) pitchIn += 1;      // pull: nose up
  if (keys.ArrowLeft || keys.KeyA) rollIn -= 1;
  if (keys.ArrowRight || keys.KeyD) rollIn += 1;
  if (mouseSteer && !P.onGround) { rollIn += clamp(mouseX * 1.6, -1, 1); pitchIn += clamp(-mouseY * 1.4, -1, 1); }
  P.pitchIn = pitchIn; P.rollIn = rollIn;

  const authority = clamp(P.speed / 38, 0.12, 1.15);
  if (P.onGround) {
    P.roll = lerp(P.roll, 0, dt * 6);
    P.pitch = lerp(P.pitch, pitchIn > 0 && P.speed > 26 ? 0.16 : 0.01, dt * 3);
    if (P.speed > 3) P.heading += rollIn * dt * clamp(P.speed / 22, 0, 1) * 0.55;
    const thrust = engineOn ? P.throttle * 7.2 : 0;
    const drag = 0.0016 * P.speed * P.speed + (P.throttle < 0.05 ? 1.6 : 0.35);
    P.speed = Math.max(0, P.speed + (thrust - drag) * dt);
    P.x += Math.sin(P.heading) * P.speed * dt;
    P.z += -Math.cos(P.heading) * P.speed * dt;
    P.y = terrainHeight(P.x, P.z) + 2.2;
    P.vspeed = 0; P.gamma = 0; P.stall = false;
    if (P.speed > 30 && pitchIn > 0) { P.onGround = false; P.pitch = 0.14; P.gamma = 0.05; say('Airborne — climb through ring 1', 2.6); }
    if (!onRunway(P.x, P.z, 26) && P.speed > 14) return crash('You ran off the strip into the tundra.');
    return;
  }

  // Airborne: pitch/roll dynamics, lift, stall, banked turns.
  P.pitch = clamp(P.pitch + pitchIn * dt * 0.85 * authority, -0.62, 0.58);
  if (!pitchIn) P.pitch = lerp(P.pitch, P.gamma, dt * 0.35);
  P.roll = clamp(P.roll + rollIn * dt * 2.1 * authority, -1.15, 1.15);
  if (!rollIn) P.roll = lerp(P.roll, 0, dt * 0.9);
  if (turb > 0.15) {
    P.roll += Math.sin(G.time * 3.1) * turb * dt * 0.55;
    P.pitch += Math.sin(G.time * 4.3 + 2) * turb * dt * 0.10;
  }
  P.heading += (9.81 * Math.tan(P.roll) / Math.max(P.speed, 16)) * dt;

  const thrust = engineOn ? P.throttle * 8.6 : 0;
  const drag = 0.0021 * P.speed * P.speed + Math.abs(P.roll) * 0.7;
  P.speed = clamp(P.speed + (thrust - drag - 9.81 * Math.sin(P.gamma) * 0.92) * dt, 0, 92);

  const liftF = clamp((P.speed - STALL * 0.72) / (STALL * 0.55), 0, 1);
  P.stall = P.speed < STALL && P.pitch > -0.05;
  const targetGamma = P.pitch * liftF - (1 - liftF) * 0.34;
  P.gamma = lerp(P.gamma, targetGamma, dt * (0.7 + liftF * 1.5));
  if (P.stall) P.pitch = lerp(P.pitch, -0.18, dt * 0.8); // nose drops

  const vx = Math.sin(P.heading) * Math.cos(P.gamma) * P.speed + P.windX;
  const vz = -Math.cos(P.heading) * Math.cos(P.gamma) * P.speed + P.windZ;
  P.vspeed = Math.sin(P.gamma) * P.speed;
  P.x += vx * dt; P.z += vz * dt; P.y += P.vspeed * dt;
  P.y = Math.min(P.y, 1500);

  // Rings
  const ring = P.rings[P.ringIdx];
  if (ring) {
    const d = Math.hypot(P.x - ring.x, P.y - ring.y, P.z - ring.z);
    if (d < ring.r) {
      ring.done = true; P.ringIdx++;
      P.combo = (P.flightT - P.lastRingT < 26) ? P.combo + 1 : 1;
      P.lastRingT = P.flightT;
      const pts = 1000 + (P.combo - 1) * 250;
      P.score += pts;
      sound.chime(P.combo);
      say(P.ringIdx >= P.rings.length ? `All rings clear! +${pts} — land back at the strip` :
        `Ring ${P.ringIdx}/${P.rings.length}  +${pts}${P.combo > 1 ? '  combo ×' + P.combo : ''}`, 2.8);
      statusEl.textContent = `Ring ${P.ringIdx} of ${P.rings.length}`;
    }
  }

  // Ground contact
  const ground = terrainHeight(P.x, P.z);
  const gearY = Math.max(ground, WATER_Y) + 2.2;
  if (P.y <= gearY) {
    const sink = -P.vspeed;
    const headErr = Math.abs(((P.heading % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI); // 0 = north
    const northbound = Math.cos(P.heading) > 0.86;
    if (onRunway(P.x, P.z, 4) && northbound && sink < 4.6 && P.speed < 58 && Math.abs(P.roll) < 0.35) {
      P.y = RUNWAY.elev + 2.2; P.onGround = true; P.pitch = 0.01; P.roll = 0;
      const soft = clamp(1 - sink / 4.6, 0, 1);
      const centre = clamp(1 - Math.abs(P.x - RUNWAY.x) / (RUNWAY.width / 2), 0, 1);
      const align = clamp(1 - headErr / 0.5, 0, 1);
      P.landing = { soft, centre, align, sink };
      sound.thud();
      if (P.ringIdx >= P.rings.length) return finishMission();
      say(`Touchdown — softness ${Math.round(soft * 100)}%. ${P.rings.length - P.ringIdx} rings still out there; take off again.`, 4);
    } else if (ground < WATER_Y && sink < 2.2 && P.speed < 40 && Math.abs(P.roll) < 0.2) {
      return crash('You ditched in the fjord. The mail is soggy, the pilot is fine.');
    } else if (onRunway(P.x, P.z, 10)) {
      return crash(sink >= 4.6 ? 'Hard arrival — the gear folded on the strip.' : 'You touched down sideways and ground-looped.');
    } else {
      return crash(ground < WATER_Y ? 'You flew into the fjord.' : 'You flew into the mountainside.');
    }
  }
}
function crash(why) {
  P.crashed = true; G.shake = 14; sound.thud();
  G.mode = 'over'; G.overTitle = 'FLIGHT OVER';
  G.overLines = [why, '', `Rings: ${P.ringIdx}/${P.rings.length}   Score: ${P.score.toLocaleString()}`,
    `Flight time: ${fmtTime(P.flightT)}   Fuel left: ${Math.round(P.fuel)}%`];
  G.finalScore = P.score;
  statusEl.textContent = why;
}
function finishMission() {
  const landPts = Math.round(2000 * (0.45 * P.landing.soft + 0.3 * P.landing.centre + 0.25 * P.landing.align));
  const fuelPts = Math.round(P.fuel) * 12;
  const timePts = Math.max(0, Math.round(2400 - P.flightT * 6));
  G.finalScore = P.score + landPts + fuelPts + timePts;
  G.mode = 'over'; G.overTitle = 'MAIL DELIVERED';
  G.overLines = [
    `${G.pal.name} complete — every ring, wheels back on the strip.`, '',
    `Rings & combos ........ ${P.score.toLocaleString()}`,
    `Landing (soft ${Math.round(P.landing.soft * 100)}% · centre ${Math.round(P.landing.centre * 100)}% · aligned ${Math.round(P.landing.align * 100)}%) ... ${landPts.toLocaleString()}`,
    `Fuel remaining ${Math.round(P.fuel)}% ........ ${fuelPts.toLocaleString()}`,
    `Time ${fmtTime(P.flightT)} ........ ${timePts.toLocaleString()}`, '',
    `TOTAL  ${G.finalScore.toLocaleString()}`,
  ];
  sound.fanfare();
  statusEl.textContent = 'Mission complete';
}
function fmtTime(s) { return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; }

// ---------- software 3D ----------
function basis(heading, pitch, roll) {
  const f = [Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), -Math.cos(heading) * Math.cos(pitch)];
  const r0 = [Math.cos(heading), 0, Math.sin(heading)];
  const u0 = [r0[1] * f[2] - r0[2] * f[1], r0[2] * f[0] - r0[0] * f[2], r0[0] * f[1] - r0[1] * f[0]];
  const c = Math.cos(roll), s = Math.sin(roll);
  const r = [r0[0] * c - u0[0] * s, r0[1] * c - u0[1] * s, r0[2] * c - u0[2] * s];
  const u = [u0[0] * c + r0[0] * s, u0[1] * c + r0[1] * s, u0[2] * c + r0[2] * s];
  return { f, r, u };
}
let CAM = { x: 0, y: 100, z: 600, b: basis(0, 0, 0) };
let FOCAL = 700;
function toCam(x, y, z) {
  const dx = x - CAM.x, dy = y - CAM.y, dz = z - CAM.z, b = CAM.b;
  return [dx * b.r[0] + dy * b.r[1] + dz * b.r[2],
          dx * b.u[0] + dy * b.u[1] + dz * b.u[2],
          dx * b.f[0] + dy * b.f[1] + dz * b.f[2]];
}
function proj(c) { return [W / 2 + c[0] / c[2] * FOCAL, H / 2 - c[1] / c[2] * FOCAL]; }
// Draw a world-space polygon (array of [x,y,z]) with near-plane clipping.
function poly(pts, fill, alpha = 1) {
  let cs = pts.map(p => toCam(p[0], p[1], p[2]));
  const NEAR = 3.5, out = [];
  for (let i = 0; i < cs.length; i++) {
    const a = cs[i], b = cs[(i + 1) % cs.length];
    if (a[2] >= NEAR) out.push(a);
    if ((a[2] >= NEAR) !== (b[2] >= NEAR)) {
      const t = (NEAR - a[2]) / (b[2] - a[2]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]);
    }
  }
  if (out.length < 3) return;
  ctx.globalAlpha = alpha; ctx.fillStyle = fill; ctx.beginPath();
  out.forEach((c, i) => { const s = proj(c); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); });
  ctx.closePath(); ctx.fill(); ctx.strokeStyle = fill; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1;
}
function line3(a, b, stroke, width) {
  const ca = toCam(...a), cb = toCam(...b);
  if (ca[2] < 3.5 || cb[2] < 3.5) return;
  const sa = proj(ca), sb = proj(cb);
  ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.beginPath();
  ctx.moveTo(sa[0], sa[1]); ctx.lineTo(sb[0], sb[1]); ctx.stroke();
}
function dot3(x, y, z, rPx, fill, alpha = 1) {
  const c = toCam(x, y, z); if (c[2] < 3.5) return null;
  const s = proj(c);
  ctx.globalAlpha = alpha; ctx.fillStyle = fill;
  ctx.beginPath(); ctx.arc(s[0], s[1], Math.max(0.7, rPx * 60 / c[2]), 0, 7); ctx.fill();
  ctx.globalAlpha = 1; return s;
}
function shade(rgb, k, fogF) {
  const fog = G.pal.fog;
  const r = clamp((rgb[0] * k) * (1 - fogF) + fog[0] * fogF, 0, 255) | 0;
  const g = clamp((rgb[1] * k) * (1 - fogF) + fog[1] * fogF, 0, 255) | 0;
  const b = clamp((rgb[2] * k) * (1 - fogF) + fog[2] * fogF, 0, 255) | 0;
  return `rgb(${r},${g},${b})`;
}
function sunDir() {
  const az = G.pal.sunAz * DEG, el = G.pal.sunEl * DEG;
  return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
}

function drawSky() {
  const pal = G.pal;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, pal.skyTop); grad.addColorStop(0.52, pal.skyMid); grad.addColorStop(0.78, pal.horizon);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  const b = CAM.b;
  // Stars (fixed on the celestial sphere, so they track the camera correctly).
  if (pal.stars > 0.03) {
    for (const st of stars) {
      const d = [Math.sin(st.az) * Math.cos(st.el), Math.sin(st.el), -Math.cos(st.az) * Math.cos(st.el)];
      const cz = d[0] * b.f[0] + d[1] * b.f[1] + d[2] * b.f[2];
      if (cz < 0.08) continue;
      const cx = d[0] * b.r[0] + d[1] * b.r[1] + d[2] * b.r[2];
      const cy = d[0] * b.u[0] + d[1] * b.u[1] + d[2] * b.u[2];
      const sx = W / 2 + cx / cz * FOCAL, sy = H / 2 - cy / cz * FOCAL;
      if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
      const tw = 0.55 + 0.45 * Math.sin(G.time * 2.2 + st.tw);
      ctx.globalAlpha = pal.stars * tw * clamp(cz, 0, 1);
      ctx.fillStyle = '#eaf2ff';
      ctx.fillRect(sx, sy, st.s, st.s);
    }
    ctx.globalAlpha = 1;
  }
  // Aurora borealis: layered sine curtains in the northern sky.
  if (pal.aurora > 0.03) drawAurora(pal.aurora);
  // Sun / moon disc with glow.
  const sd = sunDir();
  const cz = sd[0] * b.f[0] + sd[1] * b.f[1] + sd[2] * b.f[2];
  if (cz > 0.02) {
    const sx = W / 2 + (sd[0] * b.r[0] + sd[1] * b.r[1] + sd[2] * b.r[2]) / cz * FOCAL;
    const sy = H / 2 - (sd[0] * b.u[0] + sd[1] * b.u[1] + sd[2] * b.u[2]) / cz * FOCAL;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, pal.sunR * 7);
    glow.addColorStop(0, pal.sunCol + 'cc'); glow.addColorStop(0.25, pal.sunCol + '44'); glow.addColorStop(1, pal.sunCol + '00');
    ctx.fillStyle = glow; ctx.fillRect(sx - pal.sunR * 7, sy - pal.sunR * 7, pal.sunR * 14, pal.sunR * 14);
    ctx.fillStyle = pal.sunCol; ctx.beginPath(); ctx.arc(sx, sy, pal.sunR, 0, 7); ctx.fill();
    if (G.mission === 2) { // moon shading
      ctx.fillStyle = 'rgba(160,175,200,0.5)';
      ctx.beginPath(); ctx.arc(sx - 6, sy - 4, 4.5, 0, 7); ctx.arc(sx + 7, sy + 6, 3.2, 0, 7); ctx.fill();
    }
  }
}
function drawAurora(strength) {
  // Curtains anchored to the northern sky: sample azimuth across the view.
  const b = CAM.b;
  for (let band = 0; band < 3; band++) {
    const ptsTop = [], ptsBot = [];
    for (let i = 0; i <= 42; i++) {
      const az = (-0.95 + (i / 42) * 1.9) + band * 0.14; // around north
      const wave = Math.sin(az * 5.2 + G.time * 0.35 + band * 2.1) * 0.055
                 + Math.sin(az * 11.7 - G.time * 0.22 + band) * 0.03;
      const elBot = 0.23 + wave + band * 0.07;
      const elTop = elBot + 0.34 + 0.1 * Math.sin(az * 3.1 + G.time * 0.18 + band * 1.7);
      for (const [arr, el] of [[ptsBot, elBot], [ptsTop, elTop]]) {
        const d = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
        const cz = d[0] * b.f[0] + d[1] * b.f[1] + d[2] * b.f[2];
        if (cz < 0.12) { arr.push(null); continue; }
        arr.push([W / 2 + (d[0] * b.r[0] + d[1] * b.r[1] + d[2] * b.r[2]) / cz * FOCAL,
                  H / 2 - (d[0] * b.u[0] + d[1] * b.u[1] + d[2] * b.u[2]) / cz * FOCAL]);
      }
    }
    if (ptsBot.some(p => !p) || ptsTop.some(p => !p)) continue;
    const hue = band === 2 ? '150,90,220' : '70,255,170';
    const grad = ctx.createLinearGradient(0, H * 0.02, 0, H * 0.55);
    grad.addColorStop(0, `rgba(${hue},0)`);
    grad.addColorStop(0.55, `rgba(${hue},${0.50 * strength})`);
    grad.addColorStop(0.88, `rgba(${hue},${0.80 * strength})`);
    grad.addColorStop(1, `rgba(120,255,210,${0.05 * strength})`);
    ctx.fillStyle = grad; ctx.beginPath();
    ptsTop.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    for (let i = ptsBot.length - 1; i >= 0; i--) ctx.lineTo(ptsBot[i][0], ptsBot[i][1]);
    ctx.closePath(); ctx.fill();
    // Vertical rays shimmer.
    ctx.globalAlpha = 0.16 * strength; ctx.strokeStyle = `rgb(${hue})`; ctx.lineWidth = 2;
    for (let i = 2; i < 42; i += 3) {
      ctx.beginPath(); ctx.moveTo(ptsBot[i][0], ptsBot[i][1]);
      ctx.lineTo(ptsTop[i][0] + Math.sin(G.time + i) * 6, ptsTop[i][1]); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

function terrainColor(h, slope, x, z) {
  const n = 0.5 + 0.5 * Math.sin(x * 0.0041 + Math.sin(z * 0.0033) * 2.4) * Math.cos(z * 0.0037 + Math.sin(x * 0.0029) * 2.1);
  if (h < 1.2) { // water, depth-tinted
    const deep = clamp(-h / 34, 0, 1);
    const w = G.pal.water;
    return [w[0] * (1 - deep * 0.45) + 26 * (1 - deep), w[1] * (1 - deep * 0.3) + 30 * (1 - deep), w[2] + 22 * (1 - deep)];
  }
  if (h < 4.5) return [168, 156, 128];                                   // shore
  const snowLine = 265 + (n - 0.5) * 130;
  const glacier = Math.exp(-(((x - 1750) / 950) ** 2 + ((z + 2600) / 620) ** 2));
  if (glacier > 0.45 && h > 90) return [196, 224, 238];                  // glacier ice
  if (h > snowLine && slope < 0.95) return [240, 245, 252];              // snow
  if (slope > 0.62 || h > 190) return [86 + n * 24, 82 + n * 18, 84 + n * 15]; // rock
  if (h > 95) return [84 + n * 28, 102 + n * 26, 66 + n * 16];           // fell
  return [58 + n * 36, 104 + n * 38, 54 + n * 20];                       // tundra / pine shore
}

function drawTerrain() {
  const pal = G.pal, sd = sunDir();
  const cx0 = Math.round(CAM.x / 30) * 30, cz0 = Math.round(CAM.z / 30) * 30;
  const SEG = 96, RINGS = [];
  for (let i = 0; i <= 48; i++) RINGS.push(16 * Math.pow(1.14, i)); // 16 m .. ~11 km
  const verts = [];
  for (let ri = 0; ri < RINGS.length; ri++) {
    const row = [];
    for (let si = 0; si <= SEG; si++) {
      const a = si / SEG * Math.PI * 2;
      const x = cx0 + Math.sin(a) * RINGS[ri], z = cz0 - Math.cos(a) * RINGS[ri];
      const h = terrainHeight(x, z);
      row.push([x, Math.max(h, WATER_Y), z, h]);
    }
    verts.push(row);
  }
  const quads = [];
  for (let ri = 0; ri < RINGS.length - 1; ri++) {
    for (let si = 0; si < SEG; si++) {
      const a = verts[ri][si], b = verts[ri][si + 1], c = verts[ri + 1][si + 1], d = verts[ri + 1][si];
      const mx = (a[0] + c[0]) / 2, mz = (a[2] + c[2]) / 2;
      const cam = toCam(mx, (a[1] + c[1]) / 2, mz);
      if (cam[2] < -RINGS[ri + 1] * 0.9) continue; // behind camera
      if (cam[2] > 0 && (Math.abs(cam[0]) > cam[2] * 1.75 + RINGS[ri + 1] || Math.abs(cam[1]) > cam[2] * 1.25 + RINGS[ri + 1])) continue;
      quads.push({ a, b, c, d, depth: cam[2], mx, mz });
    }
  }
  quads.sort((p, q) => q.depth - p.depth);
  for (const q of quads) {
    const hAvg = (q.a[3] + q.b[3] + q.c[3] + q.d[3]) / 4;
    // Face normal for slope + diffuse light.
    const ux = q.b[0] - q.a[0], uy = q.b[1] - q.a[1], uz = q.b[2] - q.a[2];
    const vx = q.d[0] - q.a[0], vy = q.d[1] - q.a[1], vz = q.d[2] - q.a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const slope = 1 - Math.abs(ny);
    let col = terrainColor(hAvg, slope, q.mx, q.mz);
    let k = pal.amb + pal.diff * Math.max(0, nx * sd[0] + ny * sd[1] + nz * sd[2]);
    if (hAvg < 1.2) { // water sparkle toward the sun/moon
      const sp = Math.pow(Math.max(0, fbm(q.mx * 0.02 + G.time * 0.14, q.mz * 0.02, 2)), 3) * 1.5;
      col = [col[0] + G.pal.waterHi[0] * sp * 0.35, col[1] + G.pal.waterHi[1] * sp * 0.35, col[2] + G.pal.waterHi[2] * sp * 0.3];
      k = Math.max(k, 0.72);
    }
    const dist = Math.hypot(q.mx - CAM.x, q.mz - CAM.z);
    const fogF = 1 - Math.exp(-dist / 7600);
    poly([[q.a[0], q.a[1], q.a[2]], [q.b[0], q.b[1], q.b[2]], [q.c[0], q.c[1], q.c[2]], [q.d[0], q.d[1], q.d[2]]],
      shade(col, k, fogF));
  }
}

function drawClouds() {
  const sorted = clouds.map(c => ({ c, d: Math.hypot(c.x - CAM.x, c.z - CAM.z) })).sort((a, b) => b.d - a.d);
  for (const { c, d } of sorted) {
    if (d > 11000) continue;
    const cam = toCam(c.x, c.y, c.z); if (cam[2] < 60) continue;
    const s = proj(cam), scale = FOCAL / cam[2];
    const wpx = c.s * scale; if (wpx < 8) continue;
    const fogF = 1 - Math.exp(-d / 7600);
    ctx.fillStyle = G.pal.cloud + (0.30 * (1 - fogF * 0.7)) + ')';
    for (let i = 0; i < 5; i++) {
      const ox = Math.sin(c.seed + i * 2.4) * wpx * 0.34;
      const oy = Math.cos(c.seed * 2 + i * 1.7) * wpx * 0.07;
      ctx.beginPath();
      ctx.ellipse(s[0] + ox, s[1] + oy, wpx * (0.30 - i * 0.028), wpx * 0.082, 0, 0, 7);
      ctx.fill();
    }
  }
}

function drawRunway() {
  const { x: rx, z: rz, elev, length, width } = RUNWAY;
  const y = elev + 0.25, hw = width / 2, hl = length / 2;
  const fogF = 1 - Math.exp(-Math.hypot(rx - CAM.x, rz - CAM.z) / 7600);
  const k = G.pal.amb + G.pal.diff * 0.8;
  poly([[rx - hw - 9, y - 0.1, rz - hl - 14], [rx + hw + 9, y - 0.1, rz - hl - 14], [rx + hw + 9, y - 0.1, rz + hl + 14], [rx - hw - 9, y - 0.1, rz + hl + 14]],
    shade([96, 92, 84], k, fogF));
  poly([[rx - hw, y, rz - hl], [rx + hw, y, rz - hl], [rx + hw, y, rz + hl], [rx - hw, y, rz + hl]],
    shade([52, 54, 60], k, fogF));
  const paint = shade([238, 240, 242], Math.max(k, 0.55), fogF);
  // Edge lines, centreline dashes, threshold piano keys, numbers block.
  for (const s of [-1, 1])
    poly([[rx + s * (hw - 1.6), y + 0.06, rz - hl], [rx + s * (hw - 0.4), y + 0.06, rz - hl], [rx + s * (hw - 0.4), y + 0.06, rz + hl], [rx + s * (hw - 1.6), y + 0.06, rz + hl]], paint);
  for (let z = -hl + 60; z < hl - 50; z += 62)
    poly([[rx - 0.9, y + 0.06, rz + z], [rx + 0.9, y + 0.06, rz + z], [rx + 0.9, y + 0.06, rz + z + 34], [rx - 0.9, y + 0.06, rz + z + 34]], paint);
  for (const end of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      if (!i) continue;
      const bx = rx + i * 5.4;
      poly([[bx - 1.7, y + 0.06, rz + end * (hl - 46)], [bx + 1.7, y + 0.06, rz + end * (hl - 46)],
            [bx + 1.7, y + 0.06, rz + end * (hl - 12)], [bx - 1.7, y + 0.06, rz + end * (hl - 12)]], paint);
    }
  }
  // Edge + threshold lights (glow at dusk/night).
  const glow = G.pal.lights;
  for (let z = -hl; z <= hl; z += 78) {
    for (const s of [-1, 1]) {
      const lx = rx + s * (hw + 3.2), lz = rz + z;
      dot3(lx, y + 0.8, lz, 3.2, '#ffe9b0', 0.25 + glow * 0.75);
      if (glow > 0.4) dot3(lx, y + 0.8, lz, 9, '#ffdf8a', 0.16 * glow);
    }
  }
  for (let i = -3; i <= 3; i++) {
    dot3(rx + i * 6.4, y + 0.8, rz + hl + 3, 3.6, '#5dff8a', 0.3 + glow * 0.7);   // south threshold: green
    dot3(rx + i * 6.4, y + 0.8, rz - hl - 3, 3.6, '#ff5d5d', 0.3 + glow * 0.7);   // far end: red
  }
  // PAPI lights beside the south threshold.
  const onPath = P.y - elev > (P.z - hl) * 0.052;
  for (let i = 0; i < 4; i++)
    dot3(rx - hw - 8 - i * 3.4, y + 1, rz + hl - 60, 4.2, (i < 2) === onPath || i === 1 || i === 2 ? '#ffffff' : '#ff4444', 0.35 + glow * 0.65);
  // Windsack.
  const wx = rx - hw - 26, wz = rz + 190;
  line3([wx, y, wz], [wx, y + 9, wz], '#dddddd', 2);
  const wob = Math.sin(G.time * 3) * 0.6;
  poly([[wx, y + 9, wz], [wx + 7 + P.windX * 0.5, y + 8.2 + wob, wz + 1], [wx, y + 7.6, wz]], '#ff7a2f');
}

function boxFaces(cx, cy, cz, w, h, d, rot, colTop, colSide, colFront) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const corner = (lx, ly, lz) => [cx + lx * c + lz * s, cy + ly, cz - lx * s + lz * c];
  const faces = [
    { pts: [corner(-w/2, h, -d/2), corner(w/2, h, -d/2), corner(w/2, h, d/2), corner(-w/2, h, d/2)], col: colTop },
    { pts: [corner(-w/2, 0, d/2), corner(w/2, 0, d/2), corner(w/2, h, d/2), corner(-w/2, h, d/2)], col: colFront },
    { pts: [corner(w/2, 0, -d/2), corner(w/2, 0, d/2), corner(w/2, h, d/2), corner(w/2, h, -d/2)], col: colSide },
    { pts: [corner(-w/2, 0, -d/2), corner(-w/2, 0, d/2), corner(-w/2, h, d/2), corner(-w/2, h, -d/2)], col: colSide },
    { pts: [corner(-w/2, 0, -d/2), corner(w/2, 0, -d/2), corner(w/2, h, -d/2), corner(-w/2, h, -d/2)], col: colFront },
  ];
  for (const f of faces) {
    const m = f.pts.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4, a[2] + p[2] / 4], [0, 0, 0]);
    f.depth = toCam(...m)[2];
  }
  return faces.sort((a, b) => b.depth - a.depth);
}
function hexRgb(hex) { return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]; }

function drawObjects() {
  const pal = G.pal, k = pal.amb + pal.diff * 0.75;
  const items = [];
  for (const h of houses) {
    const d = Math.hypot(h.x - CAM.x, h.z - CAM.z);
    if (d < 4200) items.push({ d, draw: () => {
      const y = Math.max(terrainHeight(h.x, h.z), 4);
      const fogF = 1 - Math.exp(-d / 7600);
      const base = hexRgb(h.col);
      for (const f of boxFaces(h.x, y, h.z, h.w, h.h, h.d, h.rot,
        shade([70, 58, 54], k, fogF), shade(base.map(v => v * 0.78), k, fogF), shade(base, k, fogF)))
        poly(f.pts, f.col);
      // Pitched roof.
      const c = Math.cos(h.rot), s = Math.sin(h.rot);
      const corner = (lx, ly, lz) => [h.x + lx * c + lz * s, y + ly, h.z - lx * s + lz * c];
      const roof = shade([52, 46, 48], k, fogF);
      poly([corner(-h.w/2 - 1, h.h, -h.d/2 - 1), corner(0, h.h + h.w * 0.34, -h.d/2 - 1), corner(0, h.h + h.w * 0.34, h.d/2 + 1), corner(-h.w/2 - 1, h.h, h.d/2 + 1)], roof);
      poly([corner(h.w/2 + 1, h.h, -h.d/2 - 1), corner(0, h.h + h.w * 0.34, -h.d/2 - 1), corner(0, h.h + h.w * 0.34, h.d/2 + 1), corner(h.w/2 + 1, h.h, h.d/2 + 1)], roof);
      if (pal.lights > 0.3 && d < 2600) { // lit windows
        const r = rng((h.seed * 1e6) | 0);
        for (let i = 0; i < 4; i++)
          dot3(h.x + (r() - 0.5) * h.w * 0.7, y + h.h * (0.35 + r() * 0.4), h.z + h.d / 2 + 0.4, 2.6, '#ffd98a', pal.lights * (0.55 + r() * 0.45));
      }
    }});
  }
  // Lighthouse on its island, with a rotating beam after dark.
  {
    const lx = LIGHTHOUSE.x, lz = LIGHTHOUSE.z, ly = terrainHeight(lx, lz);
    const d = Math.hypot(lx - CAM.x, lz - CAM.z);
    if (d < 9000) items.push({ d, draw: () => {
      const fogF = 1 - Math.exp(-d / 7600);
      for (let i = 0; i < 4; i++) {
        const wdt = 11 - i * 1.3;
        for (const f of boxFaces(lx, ly + i * 11, lz, wdt, 11, wdt, 0.4,
          shade([200, 200, 200], k, fogF),
          shade(i % 2 ? [226, 226, 226] : [178, 44, 40], k, fogF),
          shade(i % 2 ? [240, 240, 240] : [198, 52, 46], k, fogF))) poly(f.pts, f.col);
      }
      for (const f of boxFaces(lx, ly + 44, lz, 7, 6, 7, 0.4, shade([40, 40, 48], k, fogF), shade([255, 230, 150], 1, fogF), shade([255, 240, 180], 1, fogF))) poly(f.pts, f.col);
      const flash = Math.pow(0.5 + 0.5 * Math.sin(G.time * 1.7), 6);
      dot3(lx, ly + 47, lz, 7 + flash * 16, '#fff3c0', 0.25 + flash * 0.75);
      if (pal.lights > 0.4) {
        const a = G.time * 0.85;
        const bx = lx + Math.sin(a) * 620, bz = lz - Math.cos(a) * 620;
        poly([[lx, ly + 47, lz], [bx, ly + 6, bz - 60], [bx, ly + 6, bz + 60]], '#ffeeb8', 0.10 * pal.lights);
      }
    }});
  }
  for (const t of trees) {
    const d = Math.hypot(t.x - CAM.x, t.z - CAM.z);
    if (d > 2600 || d < 24) continue;
    items.push({ d, draw: () => {
      const fogF = 1 - Math.exp(-d / 7600);
      const hgt = 15 * t.s, wdt = 5.4 * t.s;
      poly([[t.x - wdt, t.y, t.z], [t.x + wdt, t.y, t.z], [t.x, t.y + hgt, t.z]], shade([34, 66, 44], k, fogF));
      poly([[t.x, t.y, t.z - wdt], [t.x, t.y, t.z + wdt], [t.x, t.y + hgt * 0.92, t.z]], shade([42, 78, 52], k, fogF));
      poly([[t.x - wdt * 0.6, t.y + hgt * 0.45, t.z], [t.x + wdt * 0.6, t.y + hgt * 0.45, t.z], [t.x, t.y + hgt * 1.12, t.z]], shade([50, 92, 60], k, fogF));
    }});
  }
  for (const b of boats) {
    const bx = channelX(b.z) + b.off, d = Math.hypot(bx - CAM.x, b.z - CAM.z);
    if (d > 6000) continue;
    items.push({ d, draw: () => {
      const fogF = 1 - Math.exp(-d / 7600);
      const dir = Math.sign(b.sp);
      poly([[bx - 5, 1, b.z - 26 * dir], [bx + 5, 1, b.z - 26 * dir], [bx + 3.4, 5, b.z + 20 * dir], [bx, 5.5, b.z + 30 * dir], [bx - 3.4, 5, b.z + 20 * dir]], shade([150, 52, 44], k, fogF));
      for (const f of boxFaces(bx, 4.5, b.z - 4 * dir, 7, 6, 12, 0, shade([230, 230, 226], k, fogF), shade([210, 210, 204], k, fogF), shade([238, 238, 232], k, fogF))) poly(f.pts, f.col);
      dot3(bx, 13, b.z, 2.6, '#ffe9b0', 0.3 + pal.lights * 0.7);
    }});
  }
  items.sort((a, b) => b.d - a.d).forEach(it => it.draw());
}

function drawRings() {
  P.rings.forEach((ring, i) => {
    const d = Math.hypot(ring.x - CAM.x, ring.y - CAM.y, ring.z - CAM.z);
    if (d > 9500) return;
    const active = i === P.ringIdx, done = ring.done;
    // Ring basis: u/v perpendicular to its normal.
    let u = [ring.nz, 0, -ring.nx];
    const ul = Math.hypot(u[0], u[2]) || 1; u = [u[0] / ul, 0, u[2] / ul];
    const v = [ring.ny * u[2] - ring.nz * 0, ring.nz * u[0] - ring.nx * u[2], ring.nx * 0 - ring.ny * u[0]];
    const pulse = active ? 1 + Math.sin(G.time * 4) * 0.045 : 1;
    const pts = [];
    for (let s = 0; s <= 36; s++) {
      const a = s / 36 * Math.PI * 2;
      pts.push([ring.x + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * ring.r * pulse,
                ring.y + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * ring.r * pulse,
                ring.z + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * ring.r * pulse]);
    }
    const col = done ? 'rgba(110,220,150,0.35)' : active ? '#ffd24a' : 'rgba(140,200,255,0.55)';
    for (let s = 0; s < 36; s++) line3(pts[s], pts[s + 1], col, active ? 5 : 3);
    if (active) {
      for (let s = 0; s < 36; s += 2) line3(pts[s], pts[s + 1], 'rgba(255,210,74,0.25)', 13);
      // Light pillar so the gate reads from far away.
      poly([[ring.x - 2.2, ring.y, ring.z], [ring.x + 2.2, ring.y, ring.z], [ring.x + 2.2, 2, ring.z], [ring.x - 2.2, 2, ring.z]], '#ffd24a', 0.13);
      dot3(ring.x, ring.y + ring.r + 7, ring.z, 5, '#ffd24a', 0.6 + 0.4 * Math.sin(G.time * 4));
    }
  });
}

// Low-poly bush plane on floats, built in local space (nose = -z local? nose +f).
function drawPlane() {
  const b = basis(P.heading, P.pitch, P.roll);
  const L = (lx, ly, lz) => [ // lx right, ly up, lz forward
    P.x + b.r[0] * lx + b.u[0] * ly + b.f[0] * lz,
    P.y + b.r[1] * lx + b.u[1] * ly + b.f[1] * lz,
    P.z + b.r[2] * lx + b.u[2] * ly + b.f[2] * lz];
  const k = G.pal.amb + G.pal.diff * 0.85;
  const red = shade([196, 48, 42], k, 0), redD = shade([152, 36, 32], k, 0);
  const cream = shade([242, 238, 228], k, 0), creamD = shade([205, 200, 188], k, 0);
  const dark = shade([38, 42, 52], k, 0), glass = shade([70, 130, 170], Math.max(k, 0.7), 0);
  const faces = [];
  const quad = (pts, col) => faces.push({ pts: pts.map(p => L(...p)), col });
  // Fuselage: tapered prism sections nose(4.6) -> cabin(1.2) -> tail(-4.4)
  const sec = (z, w, top, bot) => [[-w, top, z], [w, top, z], [w, bot, z], [-w, bot, z]];
  const S = [sec(4.7, 0.62, 0.55, -0.62), sec(2.6, 0.95, 1.05, -0.85), sec(-0.6, 1.0, 1.12, -0.88), sec(-4.5, 0.34, 0.72, -0.1)];
  for (let i = 0; i < S.length - 1; i++) {
    for (let j = 0; j < 4; j++) {
      const a = S[i][j], bb = S[i][(j + 1) % 4], c = S[i + 1][(j + 1) % 4], d = S[i + 1][j];
      quad([a, bb, c, d], j === 0 ? cream : j === 2 ? redD : (i === 0 ? red : creamD));
    }
  }
  quad(S[0], dark); // cowling face
  // Cabin glass band
  quad([[-0.97, 1.06, 2.55], [0.97, 1.06, 2.55], [1.01, 0.42, 0.4], [-1.01, 0.42, 0.4]], glass);
  quad([[-1.01, 0.42, 0.4], [-0.97, 1.06, 2.55], [-0.99, 1.1, -0.7], [-1.02, 0.4, -0.7]], glass);
  quad([[1.01, 0.42, 0.4], [0.97, 1.06, 2.55], [0.99, 1.1, -0.7], [1.02, 0.4, -0.7]], glass);
  // High wing + struts + tips
  quad([[-6.4, 1.32, 1.55], [6.4, 1.32, 1.55], [6.4, 1.32, -0.15], [-6.4, 1.32, -0.15]], cream);
  quad([[-6.4, 1.18, 1.55], [6.4, 1.18, 1.55], [6.4, 1.18, -0.15], [-6.4, 1.18, -0.15]], redD);
  quad([[-6.4, 1.32, 1.55], [-5.5, 1.32, 1.55], [-5.5, 1.32, -0.15], [-6.4, 1.32, -0.15]], red);
  quad([[5.5, 1.32, 1.55], [6.4, 1.32, 1.55], [6.4, 1.32, -0.15], [5.5, 1.32, -0.15]], red);
  for (const s of [-1, 1]) quad([[s * 0.9, -0.6, 1.1], [s * 3.4, 1.2, 0.9], [s * 3.4, 1.2, 0.55], [s * 0.9, -0.6, 0.75]], dark);
  // Tailplane + fin + rudder stripe
  quad([[-2.5, 0.78, -3.9], [2.5, 0.78, -3.9], [2.5, 0.78, -4.9], [-2.5, 0.78, -4.9]], cream);
  quad([[-0.1, 0.7, -3.5], [-0.1, 2.5, -4.35], [-0.1, 2.5, -5.0], [-0.1, 0.7, -5.0]], red);
  quad([[0.1, 0.7, -3.5], [0.1, 2.5, -4.35], [0.1, 2.5, -5.0], [0.1, 0.7, -5.0]], redD);
  quad([[-0.1, 2.5, -4.35], [0.1, 2.5, -4.35], [0.1, 2.5, -5.0], [-0.1, 2.5, -5.0]], cream);
  // Floats + struts
  for (const s of [-1, 1]) {
    const fx = s * 1.55;
    quad([[fx - 0.42, -2.05, 3.4], [fx + 0.42, -2.05, 3.4], [fx + 0.42, -2.05, -2.6], [fx - 0.42, -2.05, -2.6]], cream);
    quad([[fx - 0.42, -2.05, 3.4], [fx - 0.42, -2.62, 2.6], [fx - 0.42, -2.62, -2.6], [fx - 0.42, -2.05, -2.6]], redD);
    quad([[fx + 0.42, -2.05, 3.4], [fx + 0.42, -2.62, 2.6], [fx + 0.42, -2.62, -2.6], [fx + 0.42, -2.05, -2.6]], red);
    quad([[fx - 0.42, -2.05, 3.4], [fx + 0.42, -2.05, 3.4], [fx, -2.45, 4.15]], red);
    quad([[s * 0.8, -0.8, 1.9], [fx, -2.05, 2.2], [fx, -2.05, 1.8], [s * 0.8, -0.8, 1.5]], dark);
    quad([[s * 0.8, -0.8, -0.9], [fx, -2.05, -1.2], [fx, -2.05, -1.6], [s * 0.8, -0.8, -1.3]], dark);
  }
  for (const f of faces) {
    const m = f.pts.reduce((a, p) => [a[0] + p[0] / f.pts.length, a[1] + p[1] / f.pts.length, a[2] + p[2] / f.pts.length], [0, 0, 0]);
    f.depth = toCam(...m)[2];
  }
  faces.sort((a, b2) => b2.depth - a.depth).forEach(f => poly(f.pts, f.col));
  // Propeller: blurred disc + two blades + spinner.
  const hub = L(0, 0, 4.95);
  const cam = toCam(...hub);
  if (cam[2] > 3.5) {
    const s = proj(cam), rPx = 1.85 * FOCAL / cam[2];
    ctx.globalAlpha = 0.16; ctx.fillStyle = '#cfd8e2';
    ctx.beginPath(); ctx.arc(s[0], s[1], rPx, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    for (let i = 0; i < 2; i++) {
      const a = P.prop + i * Math.PI;
      const tip = L(Math.cos(a) * 1.8, Math.sin(a) * 1.8, 4.9);
      line3(hub, tip, 'rgba(30,32,38,0.85)', Math.max(2, rPx * 0.09));
    }
    dot3(...hub, 4, '#e8e2d4');
  }
  // Navigation lights + strobe.
  dot3(...L(-6.45, 1.3, 0.7), 3.4, '#ff4040', 0.95);
  dot3(...L(6.45, 1.3, 0.7), 3.4, '#40ff70', 0.95);
  if (Math.sin(G.time * 5.2) > 0.93) dot3(...L(0, 2.55, -4.7), 6, '#ffffff', 0.95);
  // Soft shadow blob on the ground below.
  const gy = Math.max(terrainHeight(P.x, P.z), WATER_Y);
  if (P.y - gy < 160) {
    const sh = 7 + (P.y - gy) * 0.05;
    poly([[P.x - sh, gy + 0.4, P.z - sh * 0.6], [P.x + sh, gy + 0.4, P.z - sh * 0.6],
          [P.x + sh, gy + 0.4, P.z + sh * 0.6], [P.x - sh, gy + 0.4, P.z + sh * 0.6]],
      '#0a1420', clamp(0.34 - (P.y - gy) / 520, 0.05, 0.34));
  }
}

// ---------- cockpit ----------
function dial(cx, cy, r, label) {
  ctx.fillStyle = '#10141c'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
  ctx.strokeStyle = '#3d4657'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#aeb9c9'; ctx.font = `600 ${Math.max(9, r * 0.17)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.fillText(label, cx, cy + r * 0.52);
}
function needle(cx, cy, r, ang, col = '#ffd24a', wdt = 3) {
  ctx.strokeStyle = col; ctx.lineWidth = wdt; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx - Math.sin(ang) * r * 0.18, cy + Math.cos(ang) * r * 0.18);
  ctx.lineTo(cx + Math.sin(ang) * r * 0.82, cy - Math.cos(ang) * r * 0.82); ctx.stroke();
  ctx.fillStyle = '#dfe6f0'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.09, 0, 7); ctx.fill();
}
function ticks(cx, cy, r, n, a0, a1, labels) {
  ctx.fillStyle = '#dfe6f0'; ctx.strokeStyle = '#dfe6f0';
  ctx.font = `600 ${Math.max(8, r * 0.19)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * i / n;
    const x1 = cx + Math.sin(a) * r * 0.78, y1 = cy - Math.cos(a) * r * 0.78;
    const x2 = cx + Math.sin(a) * r * 0.92, y2 = cy - Math.cos(a) * r * 0.92;
    ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    if (labels && labels[i] !== undefined)
      ctx.fillText(labels[i], cx + Math.sin(a) * r * 0.6, cy - Math.cos(a) * r * 0.6);
  }
  ctx.textBaseline = 'alphabetic';
}
function drawCockpit() {
  const dashY = H * 0.665;
  // Nose cowl + prop blur over the panel top edge.
  ctx.fillStyle = '#a52a24';
  ctx.beginPath(); ctx.ellipse(W / 2, dashY + H * 0.055, W * 0.135, H * 0.075, 0, Math.PI, 0); ctx.fill();
  ctx.globalAlpha = 0.13; ctx.fillStyle = '#dfe8f2';
  ctx.beginPath(); ctx.arc(W / 2, dashY - H * 0.015, H * 0.145, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
  for (let i = 0; i < 2; i++) {
    const a = P.prop + i * Math.PI;
    ctx.strokeStyle = 'rgba(24,26,32,0.8)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(W / 2, dashY - H * 0.015);
    ctx.lineTo(W / 2 + Math.cos(a) * H * 0.14, dashY - H * 0.015 + Math.sin(a) * H * 0.14); ctx.stroke();
  }
  // Windshield pillars + glareshield.
  ctx.fillStyle = '#232a36';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W * 0.055, 0); ctx.lineTo(W * 0.16, dashY); ctx.lineTo(0, dashY + 30); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W * 0.945, 0); ctx.lineTo(W * 0.84, dashY); ctx.lineTo(W, dashY + 30); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, W, H * 0.035);
  const panel = ctx.createLinearGradient(0, dashY, 0, H);
  panel.addColorStop(0, '#2c3442'); panel.addColorStop(0.12, '#1d232f'); panel.addColorStop(1, '#12161f');
  ctx.fillStyle = panel;
  ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, dashY + 26);
  ctx.quadraticCurveTo(W / 2, dashY - H * 0.045, W, dashY + 26); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#46536a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, dashY + 26); ctx.quadraticCurveTo(W / 2, dashY - H * 0.045, W, dashY + 26); ctx.stroke();

  // Six-pack gauges, all driven by live state.
  const r = Math.min(W, H) * 0.0675;
  const gx = W / 2 - r * 2.25, gy = dashY + H * 0.060;
  const kt = P.speed * 1.944, altFt = Math.max(0, (P.y - RUNWAY.elev)) * 3.281;
  const hdgDeg = ((P.heading / DEG) % 360 + 360) % 360;
  // ASI
  dial(gx, gy, r, 'KNOTS'); ticks(gx, gy, r, 8, -2.25, 2.25, ['0', '20', '40', '60', '80', '100', '120', '140', '160']);
  ctx.strokeStyle = '#ff5d5d'; ctx.lineWidth = 4; ctx.beginPath();
  ctx.arc(gx, gy, r * 0.85, -Math.PI / 2 + (-2.25 + 4.5 * 47 / 160), -Math.PI / 2 + (-2.25 + 4.5 * 55 / 160)); ctx.stroke();
  needle(gx, gy, r, -2.25 + 4.5 * clamp(kt, 0, 160) / 160);
  // Attitude indicator
  const ax = gx + r * 2.25;
  ctx.save(); ctx.beginPath(); ctx.arc(ax, gy, r, 0, 7); ctx.clip();
  ctx.translate(ax, gy); ctx.rotate(-P.roll);
  const pitchPx = clamp(P.pitch / DEG, -30, 30) * r * 0.028;
  ctx.fillStyle = '#3d7dc4'; ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#7a5a38'; ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-r * 1.6, pitchPx - 1.5, r * 3.2, 3);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
  for (const dgr of [-20, -10, 10, 20]) {
    const yy = pitchPx - dgr * r * 0.028, ww = Math.abs(dgr) === 10 ? r * 0.34 : r * 0.2;
    ctx.beginPath(); ctx.moveTo(-ww, yy); ctx.lineTo(ww, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#3d4657'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(ax, gy, r, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ax - r * 0.55, gy); ctx.lineTo(ax - r * 0.18, gy); ctx.lineTo(ax, gy + r * 0.13);
  ctx.lineTo(ax + r * 0.18, gy); ctx.lineTo(ax + r * 0.55, gy); ctx.stroke();
  ctx.fillStyle = '#aeb9c9'; ctx.font = `600 ${Math.max(9, r * 0.17)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.fillText('ATTITUDE', ax, gy + r * 0.78);
  // Altimeter
  const lx = gx + r * 4.5;
  dial(lx, gy, r, 'ALT · FT'); ticks(lx, gy, r, 9, 0, Math.PI * 1.8, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
  needle(lx, gy, r * 0.62, (altFt / 10000) * Math.PI * 2, '#aeb9c9', 4);
  needle(lx, gy, r, ((altFt % 1000) / 1000) * Math.PI * 2);
  // Heading indicator (rotating card)
  const hx = gx, hy = gy + r * 2.18;
  dial(hx, hy, r, 'HEADING');
  ctx.save(); ctx.beginPath(); ctx.arc(hx, hy, r * 0.94, 0, 7); ctx.clip();
  ctx.translate(hx, hy); ctx.rotate(-P.heading);
  ctx.fillStyle = '#dfe6f0'; ctx.font = `700 ${r * 0.3}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const card = ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'];
  card.forEach((t, i) => {
    const a = i * Math.PI / 6;
    ctx.save(); ctx.rotate(a); ctx.fillText(t, 0, -r * 0.66); ctx.restore();
    ctx.strokeStyle = '#dfe6f0'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(Math.sin(a) * r * 0.84, -Math.cos(a) * r * 0.84);
    ctx.lineTo(Math.sin(a) * r * 0.94, -Math.cos(a) * r * 0.94); ctx.stroke();
  });
  ctx.restore(); ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffd24a'; ctx.beginPath();
  ctx.moveTo(hx, hy - r * 1.02); ctx.lineTo(hx - 7, hy - r * 0.86); ctx.lineTo(hx + 7, hy - r * 0.86); ctx.closePath(); ctx.fill();
  needle(hx, hy, r * 0.5, 0, '#ffd24a', 3);
  // Turn coordinator
  const tx = gx + r * 2.25, ty = hy;
  dial(tx, ty, r, 'TURN');
  ctx.strokeStyle = '#dfe6f0'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(tx, ty - r * 0.1, r * 0.62, Math.PI * 0.18, Math.PI * 0.82); ctx.stroke();
  const ball = clamp(P.roll * 1.4, -1, 1);
  ctx.fillStyle = '#ffd24a'; ctx.beginPath();
  ctx.arc(tx + Math.sin(ball * 0.62) * r * 0.62, ty - r * 0.1 + Math.cos(ball * 0.62) * r * 0.62, r * 0.13, 0, 7); ctx.fill();
  ctx.save(); ctx.translate(tx, ty - r * 0.22); ctx.rotate(clamp(P.roll, -0.7, 0.7));
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-r * 0.5, 0); ctx.lineTo(r * 0.5, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -r * 0.16); ctx.lineTo(0, r * 0.2); ctx.stroke(); ctx.restore();
  // Vertical speed
  const vx = gx + r * 4.5, vy = hy;
  dial(vx, vy, r, 'VERT · FPM');
  ticks(vx, vy, r, 8, -2.4, 2.4, ['-20', '-15', '-10', '-5', '0', '5', '10', '15', '20']);
  needle(vx, vy, r, clamp(P.vspeed * 196.85 / 2000, -1, 1) * 2.4);
  // Fuel gauge + throttle quadrant + yoke
  const fx = W / 2 + r * 4.7, fy = gy + r * 0.4;
  dial(fx, fy, r * 0.78, 'FUEL');
  ticks(fx, fy, r * 0.78, 4, -2.1, 2.1, ['E', '¼', '½', '¾', 'F']);
  needle(fx, fy, r * 0.78, -2.1 + 4.2 * clamp(P.fuel / 110, 0, 1), P.fuel < 18 ? '#ff5d5d' : '#ffd24a');
  const qx = W / 2 - r * 3.9, qy = gy + r * 0.2;
  ctx.fillStyle = '#10141c'; roundRect(qx - 26, qy - r * 0.95, 52, r * 1.9, 10); ctx.fill();
  ctx.strokeStyle = '#3d4657'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#aeb9c9'; ctx.font = `600 ${Math.max(9, r * 0.16)}px system-ui, sans-serif`; ctx.textAlign = 'center';
  ctx.fillText('THR', qx, qy - r * 1.08);
  const leverY = qy + r * 0.78 - P.throttle * r * 1.56;
  ctx.strokeStyle = '#8b97ab'; ctx.lineWidth = 5; ctx.beginPath();
  ctx.moveTo(qx, qy + r * 0.85); ctx.lineTo(qx, leverY); ctx.stroke();
  ctx.fillStyle = '#c4302a'; ctx.beginPath(); ctx.arc(qx, leverY, 13, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '700 11px system-ui, sans-serif'; ctx.fillText('T', qx, leverY + 4);
  // Yoke, deflecting with the controls.
  const yokeX = W / 2 + (P.rollIn || 0) * 26, yokeY = H - H * 0.055 + (P.pitchIn || 0) * -14;
  ctx.save(); ctx.translate(yokeX, yokeY); ctx.rotate((P.rollIn || 0) * 0.5);
  ctx.strokeStyle = '#39424f'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-W * 0.075, -H * 0.028); ctx.quadraticCurveTo(0, H * 0.035, W * 0.075, -H * 0.028); ctx.stroke();
  ctx.strokeStyle = '#4a5568'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(0, H * 0.02); ctx.lineTo(0, H * 0.09); ctx.stroke();
  ctx.restore();
  drawCompassStrip(hdgDeg);
}
function roundRect(x, y, w, h, rad) {
  ctx.beginPath();
  ctx.moveTo(x + rad, y); ctx.arcTo(x + w, y, x + w, y + h, rad); ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad); ctx.arcTo(x, y, x + w, y, rad); ctx.closePath();
}
function drawCompassStrip(hdgDeg) {
  const wdt = Math.min(460, W * 0.42), x0 = W / 2 - wdt / 2, y0 = 14;
  ctx.fillStyle = 'rgba(10,16,26,0.62)'; roundRect(x0, y0, wdt, 34, 8); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.rect(x0 + 4, y0, wdt - 8, 34); ctx.clip();
  ctx.textAlign = 'center'; ctx.font = '700 15px system-ui, sans-serif';
  for (let d = -60; d <= 60; d += 5) {
    let deg = Math.round((hdgDeg + d) / 5) * 5;
    const off = ((deg - hdgDeg + 540) % 360) - 180;
    const x = W / 2 + off * (wdt / 130);
    deg = ((deg % 360) + 360) % 360;
    if (deg % 30 === 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillText({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] || String(deg / 10), x, y0 + 22);
    } else if (deg % 15 === 0) { ctx.fillStyle = '#9fb2c8'; ctx.fillRect(x - 1, y0 + 12, 2, 10); }
  }
  ctx.restore();
  ctx.fillStyle = '#ffd24a'; ctx.beginPath();
  ctx.moveTo(W / 2, y0 + 34); ctx.lineTo(W / 2 - 7, y0 + 24); ctx.lineTo(W / 2 + 7, y0 + 24); ctx.closePath(); ctx.fill();
  // Next-ring bearing bug.
  const tgt = targetInfo();
  if (tgt) {
    const off = clamp(((tgt.bearing - hdgDeg + 540) % 360) - 180, -62, 62);
    const x = W / 2 + off * (wdt / 130);
    ctx.fillStyle = '#ffd24a'; ctx.beginPath(); ctx.arc(x, y0 + 8, 5, 0, 7); ctx.fill();
  }
}
function targetInfo() {
  const ring = P.rings[P.ringIdx];
  const t = ring || { x: RUNWAY.x, y: RUNWAY.elev, z: 0 };
  const dx = t.x - P.x, dz = t.z - P.z;
  return { t, dist: Math.hypot(dx, t.y - P.y, dz), bearing: ((Math.atan2(dx, -dz) / DEG) + 360) % 360, isRing: !!ring };
}

// ---------- HUD ----------
function drawHUD() {
  const kt = P.speed * 1.944, altFt = Math.max(0, (P.y - RUNWAY.elev)) * 3.281;
  const hdgDeg = ((P.heading / DEG) % 360 + 360) % 360;
  if (G.cam === 'chase') {
    drawCompassStrip(hdgDeg);
    // Speed / altitude tapes.
    tape(26, H * 0.30, H * 0.40, kt, 10, 160, 'KT', v => Math.round(v));
    tape(W - 92, H * 0.30, H * 0.40, altFt, 200, 6000, 'FT', v => Math.round(v / 10) * 10);
    // Fuel + throttle bars, bottom left.
    bar(26, H - 86, 190, 15, P.fuel / 110, P.fuel < 18 ? '#ff5d5d' : '#ffd24a', `FUEL ${Math.round(P.fuel)}%`);
    bar(26, H - 58, 190, 15, P.throttle, '#7fd4ff', `THR ${Math.round(P.throttle * 100)}%`);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = '600 13px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`WIND ${Math.round(Math.abs(P.windX) * 1.944)} kt ${P.windX > 0 ? '→' : '←'}`, 26, H - 100);
  }
  // Score block, top right.
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(10,16,26,0.55)'; roundRect(W - 252, 14, 238, 86, 10); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText(P.score.toLocaleString(), W - 30, 48);
  ctx.font = '600 14px system-ui, sans-serif'; ctx.fillStyle = '#cfe0f2';
  const tgt = targetInfo();
  ctx.fillText(tgt.isRing ? `RING ${P.ringIdx + 1}/${P.rings.length} · ${(tgt.dist / 1000).toFixed(1)} km` : `LAND AT THE STRIP · ${(tgt.dist / 1000).toFixed(1)} km`, W - 30, 72);
  ctx.fillText(`${fmtTime(P.flightT)}  ·  ${G.pal.name}`, W - 30, 92);
  // Direction chevron toward the target.
  if (tgt) {
    const c = toCam(tgt.t.x, tgt.t.y, tgt.t.z);
    let sx, sy;
    if (c[2] > 4) { const s = proj(c); sx = clamp(s[0], 70, W - 70); sy = clamp(s[1], 90, H - 130); }
    else {
      const rel = ((tgt.bearing - hdgDeg + 540) % 360) - 180;
      sx = W / 2 + Math.sign(rel || 1) * (W / 2 - 80); sy = H * 0.42;
    }
    const onScreen = c[2] > 4 && sx > 75 && sx < W - 75 && sy > 95 && sy < H - 135;
    if (!onScreen) {
      const ang = Math.atan2(sy - H / 2, sx - W / 2);
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(ang);
      ctx.fillStyle = '#ffd24a'; ctx.beginPath();
      ctx.moveTo(20, 0); ctx.lineTo(-12, -13); ctx.lineTo(-5, 0); ctx.lineTo(-12, 13); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  drawMinimap();
  // Warnings + centre message.
  ctx.textAlign = 'center';
  if (P.stall && !P.onGround) {
    ctx.fillStyle = Math.sin(G.time * 10) > 0 ? '#ff4444' : '#ffb0b0';
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillText('⚠ STALL — NOSE DOWN', W / 2, H * 0.20);
  } else if (P.fuel <= 0 && !P.onGround) {
    ctx.fillStyle = '#ffb35d'; ctx.font = '800 24px system-ui, sans-serif';
    ctx.fillText('ENGINE OUT — GLIDE TO THE STRIP', W / 2, H * 0.20);
  } else if (P.fuel < 18) {
    ctx.fillStyle = '#ffb35d'; ctx.font = '700 19px system-ui, sans-serif';
    ctx.fillText('LOW FUEL', W / 2, H * 0.20);
  }
  if (G.msgT > 0) {
    ctx.font = '700 21px system-ui, sans-serif';
    const tw = ctx.measureText(G.msg).width;
    ctx.fillStyle = 'rgba(10,16,26,0.62)'; roundRect(W / 2 - tw / 2 - 18, H * 0.115, tw + 36, 40, 10); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.fillText(G.msg, W / 2, H * 0.115 + 27);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.fillText('W/S throttle · ↑↓ pitch · ←→/A D roll · C camera · P pause · R restart · M mute', W / 2, H - 14);
}
function tape(x, y, h, value, step, max, unit, fmt) {
  ctx.fillStyle = 'rgba(10,16,26,0.55)'; roundRect(x, y, 66, h, 9); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.rect(x, y + 4, 66, h - 8); ctx.clip();
  ctx.textAlign = 'center'; ctx.font = '600 13px system-ui, sans-serif';
  const pxPer = h / (step * 6);
  const first = Math.floor((value - step * 3) / step) * step;
  for (let v = first; v <= value + step * 3; v += step) {
    if (v < 0 || v > max) continue;
    const yy = y + h / 2 - (v - value) * pxPer;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(x + 6, yy, 12, 2);
    ctx.fillText(fmt(v), x + 40, yy + 4.5);
  }
  ctx.restore();
  ctx.fillStyle = '#ffd24a'; ctx.beginPath();
  ctx.moveTo(x + 66, y + h / 2); ctx.lineTo(x + 54, y + h / 2 - 9); ctx.lineTo(x + 54, y + h / 2 + 9); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0a101a'; roundRect(x + 8, y + h / 2 - 14, 46, 28, 6); ctx.fill();
  ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.font = '800 16px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(fmt(value), x + 31, y + h / 2 + 6);
  ctx.fillStyle = '#9fb2c8'; ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(unit, x + 33, y + 16);
}
function bar(x, y, w, h, frac, col, label) {
  ctx.fillStyle = 'rgba(10,16,26,0.6)'; roundRect(x, y, w, h, 5); ctx.fill();
  ctx.fillStyle = col; roundRect(x + 2, y + 2, Math.max(0, (w - 4) * clamp(frac, 0, 1)), h - 4, 4); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '700 11.5px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(label, x + 8, y + h - 4);
}
function drawMinimap() {
  const r = 74, cx = W - r - 22, cy = H - r - 34;
  ctx.fillStyle = 'rgba(8,20,34,0.72)'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(160,190,220,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, 7); ctx.clip();
  const scale = r / 3300;
  const map = (x, z) => [cx + (x - P.x) * scale, cy + (z - P.z) * scale];
  // Fjord channel
  ctx.strokeStyle = 'rgba(90,170,220,0.85)'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let z = -6800; z <= 3200; z += 260) {
    const s = map(channelX(z), z);
    z === -6800 ? ctx.moveTo(s[0], s[1]) : ctx.lineTo(s[0], s[1]);
  }
  ctx.stroke();
  // Runway
  const [rx1, ry1] = map(RUNWAY.x, -RUNWAY.length / 2), [rx2, ry2] = map(RUNWAY.x, RUNWAY.length / 2);
  ctx.strokeStyle = '#e8edf4'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(rx1, ry1); ctx.lineTo(rx2, ry2); ctx.stroke();
  // Rings
  P.rings.forEach((ring, i) => {
    const s = map(ring.x, ring.z);
    ctx.fillStyle = ring.done ? '#5ddc8a' : i === P.ringIdx ? '#ffd24a' : 'rgba(150,200,255,0.8)';
    ctx.beginPath(); ctx.arc(s[0], s[1], i === P.ringIdx ? 5 : 3.4, 0, 7); ctx.fill();
  });
  ctx.restore();
  // Plane arrow (north up)
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(P.heading);
  ctx.fillStyle = '#ffffff'; ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6.5, 8); ctx.lineTo(0, 4); ctx.lineTo(-6.5, 8); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#cfe0f2'; ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - r + 15);
}

// ---------- menu / game over ----------
function menuCards() {
  const w = Math.min(300, W * 0.27), h = 168, gap = 22;
  const total = w * 3 + gap * 2, x0 = W / 2 - total / 2, y = H * 0.565;
  return MISSIONS.map((m, i) => ({ i, x: x0 + i * (w + gap), y, w, h }));
}
function drawMenu() {
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(6,12,22,0.34)'; ctx.fillRect(0, 0, W, H);
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 3;
  ctx.fillStyle = '#ffffff'; ctx.font = `900 ${Math.min(76, W * 0.062)}px system-ui, sans-serif`;
  ctx.fillText('GLACIER POST', W / 2, H * 0.185);
  ctx.fillStyle = '#ffd24a'; ctx.font = `italic 700 ${Math.min(30, W * 0.026)}px Georgia, serif`;
  ctx.fillText('— Aurora Run —', W / 2, H * 0.185 + 44);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText('Fly the mail up an arctic fjord, thread every glowing ring, and bring her home to the village strip.', W / 2, H * 0.185 + 82);
  for (const card of menuCards()) {
    const m = MISSIONS[card.i];
    const hover = mouseX * W / 2 + W / 2 >= card.x && mouseX * W / 2 + W / 2 <= card.x + card.w &&
                  mouseY * H / 2 + H / 2 >= card.y && mouseY * H / 2 + H / 2 <= card.y + card.h;
    ctx.fillStyle = hover ? 'rgba(18,34,56,0.92)' : 'rgba(10,20,36,0.82)';
    roundRect(card.x, card.y, card.w, card.h, 16); ctx.fill();
    ctx.strokeStyle = hover ? '#ffd24a' : 'rgba(150,185,225,0.55)'; ctx.lineWidth = hover ? 2.6 : 1.6; ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd24a'; ctx.font = '900 15px system-ui, sans-serif';
    ctx.fillText(`MISSION ${card.i + 1}  ·  PRESS ${card.i + 1}`, card.x + 20, card.y + 34);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 25px system-ui, sans-serif';
    ctx.fillText(m.name, card.x + 20, card.y + 68);
    ctx.fillStyle = '#bcd2ea'; ctx.font = '600 14.5px system-ui, sans-serif';
    ctx.fillText(m.sub, card.x + 20, card.y + 92);
    ctx.fillStyle = 'rgba(255,255,255,0.82)'; ctx.font = '500 13.5px system-ui, sans-serif';
    wrapText(m.desc, card.x + 20, card.y + 118, card.w - 40, 18);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('W / S throttle · ↓ pull up, ↑ push down · ← → or A / D bank · C cockpit · P pause · R restart · M mute · click in flight for mouse steering', W / 2, H * 0.565 + 212);
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = '500 13px system-ui, sans-serif';
  ctx.fillText('Real lift and stall, crosswind gusts, finite fuel — and the landing is scored. Soft, centred, aligned.', W / 2, H * 0.565 + 238);
}
function wrapText(text, x, y, maxW, lh) {
  const words = text.split(' '); let line = '';
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW && line) { ctx.fillText(line, x, y); y += lh; line = ''; }
    line += w + ' ';
  }
  ctx.fillText(line, x, y);
}
function drawOver() {
  ctx.fillStyle = 'rgba(6,12,22,0.55)'; ctx.fillRect(0, 0, W, H);
  const w = Math.min(640, W * 0.86), h = 330, x = W / 2 - w / 2, y = H / 2 - h / 2;
  ctx.fillStyle = 'rgba(10,20,36,0.92)'; roundRect(x, y, w, h, 20); ctx.fill();
  ctx.strokeStyle = P.crashed ? '#ff7a6e' : '#ffd24a'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = P.crashed ? '#ff9a8e' : '#ffd24a'; ctx.font = '900 42px system-ui, sans-serif';
  ctx.fillText(G.overTitle, W / 2, y + 66);
  ctx.fillStyle = '#eaf1fa'; ctx.font = '600 16.5px system-ui, sans-serif';
  G.overLines.forEach((line, i) => {
    if (line.startsWith('TOTAL')) { ctx.font = '900 27px system-ui, sans-serif'; ctx.fillStyle = '#ffd24a'; }
    ctx.fillText(line, W / 2, y + 112 + i * 27);
  });
  ctx.font = '700 16px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText('Press R to fly again · Q for the mission board', W / 2, y + h - 26);
}

// ---------- camera & render ----------
let camSmooth = null;
function updateCamera(dt) {
  FOCAL = H * 0.92;
  if (G.mode === 'menu') {
    const a = G.menuT * 0.045;
    CAM.x = channelX(-900) + Math.sin(a) * 1500;
    CAM.z = -900 + Math.cos(a) * 1500;
    CAM.y = 430 + Math.sin(G.menuT * 0.11) * 60;
    const look = { x: channelX(-1300), y: 130, z: -1300 };
    const dx = look.x - CAM.x, dy = look.y - CAM.y, dz = look.z - CAM.z;
    CAM.b = basis(Math.atan2(dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)), 0);
    return;
  }
  if (G.cam === 'cockpit') {
    const b = basis(P.heading, P.pitch, P.roll);
    CAM.x = P.x + b.f[0] * 0.8 + b.u[0] * 1.55;
    CAM.y = P.y + b.f[1] * 0.8 + b.u[1] * 1.55;
    CAM.z = P.z + b.f[2] * 0.8 + b.u[2] * 1.55;
    CAM.b = b; camSmooth = null;
    return;
  }
  // Chase: behind and above, lagging the plane's attitude.
  const back = basis(P.heading, clamp(P.gamma, -0.4, 0.4), 0);
  const dist = 30 + P.speed * 0.12;
  const tx = P.x - back.f[0] * dist, ty = P.y - back.f[1] * dist + 9.5, tz = P.z - back.f[2] * dist;
  if (!camSmooth || dt === 0) camSmooth = { x: tx, y: ty, z: tz, heading: P.heading, pitch: P.pitch, roll: P.roll };
  const k = dt === 0 ? 1 : 1 - Math.exp(-dt * 4.2);
  camSmooth.x = lerp(camSmooth.x, tx, k); camSmooth.y = lerp(camSmooth.y, ty, k); camSmooth.z = lerp(camSmooth.z, tz, k);
  let dh = ((P.heading - camSmooth.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  camSmooth.heading += dh * k;
  camSmooth.pitch = lerp(camSmooth.pitch, P.pitch, k);
  camSmooth.roll = lerp(camSmooth.roll, P.roll, k);
  CAM.x = camSmooth.x; CAM.y = Math.max(camSmooth.y, terrainHeight(camSmooth.x, camSmooth.z) + 4); CAM.z = camSmooth.z;
  const lookX = P.x + Math.sin(P.heading) * 55, lookZ = P.z - Math.cos(P.heading) * 55;
  const dx = lookX - CAM.x, dy = (P.y + 2.5) - CAM.y, dz = lookZ - CAM.z;
  CAM.b = basis(Math.atan2(dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)), camSmooth.roll * 0.38);
}
function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (G.shake > 0.2) ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
  drawSky();
  drawClouds();
  drawTerrain();
  drawRunway();
  drawObjects();
  if (G.mode !== 'menu') drawRings();
  if (G.mode !== 'menu' && G.cam === 'chase') drawPlane();
  if (G.mode === 'menu') {
    // Parked mail plane on the strip for the title scene is far away; the
    // orbiting fjord shot carries the menu.
    drawMenu();
  } else {
    if (G.cam === 'cockpit' && G.mode !== 'over') drawCockpit();
    drawHUD();
    if (G.mode === 'paused') {
      ctx.fillStyle = 'rgba(6,12,22,0.5)'; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff'; ctx.font = '900 44px system-ui, sans-serif';
      ctx.fillText('PAUSED', W / 2, H / 2 - 10);
      ctx.font = '600 17px system-ui, sans-serif';
      ctx.fillText('P to resume · R restart · Q mission board', W / 2, H / 2 + 30);
    }
    if (G.mode === 'over') drawOver();
  }
}

// ---------- screenshot poses (deterministic) ----------
function setupShot(name) {
  G.shot = name;
  const poses = {
    chase:   { mission: 0, cam: 'chase',   x: channelX(-1150) - 150, y: 258, z: -1150, heading: -4 * DEG, pitch: 3 * DEG, roll: -16 * DEG, speed: 47, throttle: 0.72, fuel: 78, ringIdx: 1, score: 1000, t: 74 },
    cockpit: { mission: 0, cam: 'cockpit', x: RUNWAY.x + 5, y: RUNWAY.elev + 88, z: 1760, heading: -1.5 * DEG, pitch: -2.5 * DEG, roll: 3 * DEG, speed: 36, throttle: 0.34, fuel: 41, ringIdx: 5, score: 6250, t: 402 },
    aurora:  { mission: 2, cam: 'chase',   x: channelX(-1220) - 90, y: 252, z: -1220, heading: -5 * DEG, pitch: 4 * DEG, roll: 13 * DEG, speed: 49, throttle: 0.8, fuel: 66, ringIdx: 1, score: 1250, t: 131 },
    landing: { mission: 1, cam: 'chase',   x: RUNWAY.x - 4, y: RUNWAY.elev + 26, z: 640, heading: 0.5 * DEG, pitch: -1 * DEG, roll: -4 * DEG, speed: 34, throttle: 0.22, fuel: 29, ringIdx: 7, score: 8100, t: 468 },
  };
  const pose = poses[name] || poses.chase;
  G.mission = pose.mission; G.pal = MISSIONS[pose.mission]; G.mode = 'fly'; G.cam = pose.cam;
  resetPlane();
  Object.assign(P, {
    x: pose.x, y: pose.y, z: pose.z, heading: pose.heading, pitch: pose.pitch, roll: pose.roll,
    gamma: pose.pitch * 0.8, speed: pose.speed, throttle: pose.throttle, fuel: pose.fuel,
    onGround: false, ringIdx: pose.ringIdx, score: pose.score, flightT: pose.t,
    vspeed: Math.sin(pose.pitch) * pose.speed, combo: 2, pitchIn: 0, rollIn: 0, windX: G.pal.wind, windZ: 0,
  });
  P.rings.forEach((r, i) => { r.done = i < pose.ringIdx; });
  G.time = 26.4; // fixed phase for aurora / lights / prop
  P.prop = 0.7;
  say(name === 'cockpit' ? 'Final approach — PAPI whites, flare at the piano keys' :
      name === 'landing' ? 'Short final — ease her down on the centreline' :
      name === 'aurora' ? 'Aurora Night — follow the golden rings home' :
      'Dawn Fjord — ring 2 dead ahead', 999);
  updateCamera(0);
}

// ---------- main loop ----------
resetPlane();
if (SHOT) setupShot(SHOT);
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min((now - last) / 1000, 0.05); last = now;
  if (G.shot) { // frozen pose, living sky: advance only ambient time a touch
    G.time += dt * 0.25; P.prop += dt * 30;
    for (const b of boats) b.z += b.sp * dt;
    updateCamera(0); render(); return;
  }
  G.time += dt; G.menuT += dt;
  if (G.msgT > 0) G.msgT -= dt;
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 26);
  for (const b of boats) { b.z += b.sp * dt; if (b.z > 2600) b.z = -6200; if (b.z < -6400) b.z = 2400; }
  if (G.mode === 'fly') {
    // Fixed-step physics for stable flight feel.
    let remain = dt;
    while (remain > 0 && G.mode === 'fly') { const h = Math.min(remain, 1 / 120); stepPhysics(h); remain -= h; }
  }
  if (G.mode !== 'menu') {
    sound.update(dt, P.throttle, P.speed, P.fuel > 0, P.stall && !P.onGround);
  }
  updateCamera(dt);
  render();
}
requestAnimationFrame(frame);
