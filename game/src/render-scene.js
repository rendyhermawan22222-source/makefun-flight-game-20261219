// Scene renderer: hand-rolled perspective canvas 3D — sky, sea, island cones,
// runways with markings, target rings, storm fronts, chase aircraft and cockpit.
// No library, no images: every pixel is drawn from the world data each frame.
import { STRIPS, STORM_FRONTS, terrainHeightAt, seededRand } from "./world-data.js";
import { clamp, headingDeg } from "./flight-model.js";

export const VIEW_W = 1280, VIEW_H = 720;
const FOCAL = 760;

// Project a world point into screen space for the given camera.
export function makeProjector(cam) {
  const sh = Math.sin(cam.heading), ch = Math.cos(cam.heading);
  return (x, y, z) => {
    const dx = x - cam.x, dz = z - cam.z;
    const fwd = dx * sh + dz * ch;
    const right = dx * ch - dz * sh;
    if (fwd < 8) return null;
    return {
      x: VIEW_W / 2 + (right / fwd) * FOCAL,
      y: VIEW_H * 0.52 - ((y - cam.y) / fwd) * FOCAL + cam.pitch * 420 + cam.bank * (right / fwd) * 90,
      fwd, scale: FOCAL / fwd,
    };
  };
}
export function cameraFor(a, mode) {
  const fx = Math.sin(a.heading), fz = Math.cos(a.heading);
  if (mode === "cockpit") return { x: a.x + fx * 4, y: a.y + 4.2, z: a.z + fz * 4, heading: a.heading, pitch: a.pitch, bank: a.bank };
  return { x: a.x - fx * 46, y: a.y + 17, z: a.z - fz * 46, heading: a.heading, pitch: a.pitch * 0.55, bank: a.bank * 0.55 };
}

// ---- Sky, sun, clouds, sea ----
export function drawSkyAndSea(ctx, a, wind, t, dusk) {
  const stormK = wind ? wind.storm : 0;
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H * 0.62);
  if (dusk) { sky.addColorStop(0, "#2b3a6e"); sky.addColorStop(0.55, "#c96f4a"); sky.addColorStop(1, "#f2b879"); }
  else if (stormK > 0.35) { sky.addColorStop(0, "#33404f"); sky.addColorStop(0.6, "#5d6d7a"); sky.addColorStop(1, "#8b98a0"); }
  else { sky.addColorStop(0, "#2e6fb7"); sky.addColorStop(0.55, "#7db8dd"); sky.addColorStop(1, "#cfe9f2"); }
  ctx.fillStyle = sky; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Sun with halo (hidden behind storm).
  if (stormK < 0.6) {
    const sx = VIEW_W * 0.78, sy = dusk ? VIEW_H * 0.42 : VIEW_H * 0.16;
    const halo = ctx.createRadialGradient(sx, sy, 8, sx, sy, 150);
    halo.addColorStop(0, "rgba(255,244,200,0.95)"); halo.addColorStop(0.25, "rgba(255,230,160,0.45)"); halo.addColorStop(1, "rgba(255,230,160,0)");
    ctx.fillStyle = halo; ctx.fillRect(sx - 160, sy - 160, 320, 320);
    ctx.fillStyle = "#fff6d8"; ctx.beginPath(); ctx.arc(sx, sy, 26, 0, 7); ctx.fill();
  }
  drawCloudLayer(ctx, a, t, stormK, dusk);
  // Sea: gradient + moving whitecap streaks keyed to heading so it feels flown over.
  const sea = ctx.createLinearGradient(0, VIEW_H * 0.5, 0, VIEW_H);
  if (dusk) { sea.addColorStop(0, "#7a5a6e"); sea.addColorStop(0.3, "#33506e"); sea.addColorStop(1, "#16283f"); }
  else if (stormK > 0.35) { sea.addColorStop(0, "#4d6266"); sea.addColorStop(1, "#22343a"); }
  else { sea.addColorStop(0, "#3f96b8"); sea.addColorStop(0.35, "#1f6f96"); sea.addColorStop(1, "#0d4468"); }
  ctx.fillStyle = sea; ctx.fillRect(0, VIEW_H * 0.5, VIEW_W, VIEW_H * 0.5);
}
function drawCloudLayer(ctx, a, t, stormK, dusk) {
  const rand = seededRand(777);
  for (let i = 0; i < 26; i++) {
    const ang = rand() * Math.PI * 2, dist = 2600 + rand() * 5200;
    const wx = a.x + Math.sin(ang) * dist + t * 6, wz = a.z + Math.cos(ang) * dist;
    const rel = Math.atan2(wx - a.x, wz - a.z) - a.heading;
    let d = rel; while (d > Math.PI) d -= 7; while (d < -Math.PI) d += 7;
    if (Math.abs(d) > 1.15) continue;
    const cx = VIEW_W / 2 + Math.tan(d) * FOCAL, cy = 70 + rand() * 190 - (a.y - 300) * 0.02;
    const w = 90 + rand() * 190, dark = stormK > 0.35;
    ctx.fillStyle = dark ? "rgba(52,62,72,0.88)" : dusk ? "rgba(255,205,170,0.75)" : "rgba(255,255,255,0.82)";
    for (let p = 0; p < 5; p++) { ctx.beginPath(); ctx.ellipse(cx + (p - 2) * w * 0.24, cy + Math.sin(p * 2.1) * 9, w * (0.32 - Math.abs(p - 2) * 0.05), w * 0.13, 0, 0, 7); ctx.fill(); }
    ctx.fillStyle = dark ? "rgba(38,46,54,0.55)" : "rgba(190,215,235,0.5)";
    ctx.beginPath(); ctx.ellipse(cx, cy + w * 0.09, w * 0.46, w * 0.1, 0, 0, 7); ctx.fill();
  }
}
// Sea grid + whitecaps in world space so speed reads at a glance.
export function drawSeaGrid(ctx, proj, a, t) {
  ctx.lineWidth = 1;
  const step = 680, range = 5600;
  const gx = Math.round(a.x / step), gz = Math.round(a.z / step);
  ctx.strokeStyle = "rgba(210,240,250,0.10)";
  for (let i = -12; i <= 12; i++) {
    line3(ctx, proj, (gx + i) * step, 0, a.z - range, (gx + i) * step, 0, a.z + range);
    line3(ctx, proj, a.x - range, 0, (gz + i) * step, a.x + range, 0, (gz + i) * step);
  }
  const rand = seededRand(Math.floor(a.x / 900) * 131 + Math.floor(a.z / 900) * 17);
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  for (let i = 0; i < 130; i++) {
    const x = a.x + (rand() - 0.5) * 7000, z = a.z + (rand() - 0.5) * 7000;
    if (terrainHeightAt(x, z) > 6) continue;
    const p = proj(x, 1, z); if (!p || p.fwd > 4200) continue;
    const w = clamp(p.scale * 26, 2, 30);
    ctx.beginPath(); ctx.moveTo(p.x - w, p.y); ctx.quadraticCurveTo(p.x, p.y - w * 0.22, p.x + w, p.y); ctx.stroke();
  }
}
function line3(ctx, proj, x1, y1, z1, x2, y2, z2) {
  // Segment with near-plane clipping by subdivision.
  let prev = null;
  for (let i = 0; i <= 24; i++) {
    const k = i / 24;
    const p = proj(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k, z1 + (z2 - z1) * k);
    if (p && prev) { ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(p.x, p.y); ctx.stroke(); }
    prev = p;
  }
}
function poly3(ctx, proj, pts, fill, stroke) {
  const ps = pts.map((p) => proj(p[0], p[1], p[2]));
  if (ps.some((p) => !p)) return false;
  ctx.beginPath(); ps.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.4; ctx.stroke(); }
  return true;
}

// ---- Islands: sand rim, green cone, trees, houses, lighthouse, volcano smoke ----
export function drawIslands(ctx, proj, a, t, dusk) {
  const sorted = [...STRIPS].sort((p, q) => dist2(a, q) - dist2(a, p));
  for (const s of sorted) {
    const d = Math.hypot(a.x - s.x, a.z - s.z);
    if (d > 12500) continue;
    // Sand rim + island cone in stacked rings for a shaded, terraced look.
    for (let ring = 5; ring >= 0; ring--) {
      const r = s.island * (0.32 + ring * 0.145);
      const y = ring === 5 ? 1 : terrainHeightAt(s.x + r * 0.72, s.z) * 0.92;
      const pts = [];
      for (let i = 0; i < 22; i++) { const ang = (i / 22) * Math.PI * 2; const rr = r * (1 + 0.13 * Math.sin(ang * 3 + s.x)); pts.push([s.x + Math.sin(ang) * rr, Math.max(1, y * (0.75 + 0.25 * Math.cos(ang))), s.z + Math.cos(ang) * rr]); }
      const cols = ["#e8d9a0", "#cdb87e", "#7fae56", "#5d9448", "#477c3c", "#386631"];
      poly3(ctx, proj, pts, s.kind === "volcano" && ring < 2 ? "#6e5a52" : cols[5 - ring]);
    }
    if (d < 6500) drawIslandDetail(ctx, proj, s, t, dusk);
    drawRunway(ctx, proj, s, dusk);
    // Name label floating over the strip.
    const lp = proj(s.x, terrainHeightAt(s.x, s.z) + 150, s.z);
    if (lp && d < 9000) {
      ctx.font = "bold 15px system-ui"; ctx.textAlign = "center";
      ctx.fillStyle = "rgba(8,24,36,0.55)"; const w = ctx.measureText(s.name).width + 16;
      ctx.fillRect(lp.x - w / 2, lp.y - 16, w, 22);
      ctx.fillStyle = "#ffe9b0"; ctx.fillText(s.name, lp.x, lp.y);
    }
  }
}
const dist2 = (a, s) => (a.x - s.x) ** 2 + (a.z - s.z) ** 2;
function drawIslandDetail(ctx, proj, s, t, dusk) {
  const rand = seededRand(Math.abs(Math.round(s.x * 3 + s.z)) + 41);
  // Palm / pine trees: trunk + canopy triangles.
  for (let i = 0; i < 46; i++) {
    const ang = rand() * Math.PI * 2, r = s.island * (0.3 + rand() * 0.62);
    const x = s.x + Math.sin(ang) * r, z = s.z + Math.cos(ang) * r;
    const y = terrainHeightAt(x, z); if (y < 8) continue;
    const p = proj(x, y, z); if (!p || p.fwd > 5200) continue;
    const h = clamp(p.scale * 34, 3, 44);
    ctx.fillStyle = "#5a4630"; ctx.fillRect(p.x - 1, p.y - h * 0.45, 2.4, h * 0.45);
    ctx.fillStyle = i % 3 ? "#2f6e35" : "#3f8a44";
    ctx.beginPath(); ctx.moveTo(p.x, p.y - h); ctx.lineTo(p.x - h * 0.34, p.y - h * 0.38); ctx.lineTo(p.x + h * 0.34, p.y - h * 0.38); ctx.closePath(); ctx.fill();
  }
  // Village houses with lit windows at dusk.
  const houses = s.kind === "village" || s.kind === "port" ? 14 : s.kind === "clinic" ? 7 : 5;
  for (let i = 0; i < houses; i++) {
    const ang = rand() * Math.PI * 2, r = 190 + rand() * 420;
    const x = s.x + Math.sin(ang) * r, z = s.z + Math.cos(ang) * r;
    const y = terrainHeightAt(x, z); const p = proj(x, y, z);
    if (!p || p.fwd > 4200) continue;
    const w = clamp(p.scale * 30, 3, 40), h = w * 0.62;
    ctx.fillStyle = i % 2 ? "#e8ddc8" : "#d9c9a8"; ctx.fillRect(p.x - w / 2, p.y - h, w, h);
    ctx.fillStyle = "#a04a38"; ctx.beginPath(); ctx.moveTo(p.x - w * 0.62, p.y - h); ctx.lineTo(p.x, p.y - h * 1.55); ctx.lineTo(p.x + w * 0.62, p.y - h); ctx.closePath(); ctx.fill();
    if (dusk) { ctx.fillStyle = "#ffd977"; ctx.fillRect(p.x - w * 0.22, p.y - h * 0.62, w * 0.16, h * 0.3); ctx.fillRect(p.x + w * 0.08, p.y - h * 0.62, w * 0.16, h * 0.3); }
  }
  if (s.kind === "lighthouse") drawLighthouse(ctx, proj, s, t);
  if (s.kind === "volcano") drawVolcanoSmoke(ctx, proj, s, t);
  if (s.kind === "clinic") { const p = proj(s.x + 150, terrainHeightAt(s.x + 150, s.z + 90) + 26, s.z + 90); if (p) { ctx.fillStyle = "#ffffff"; ctx.fillRect(p.x - 15, p.y - 5, 30, 10); ctx.fillRect(p.x - 5, p.y - 15, 10, 30); ctx.fillStyle = "#d23b3b"; ctx.fillRect(p.x - 11, p.y - 3, 22, 6); ctx.fillRect(p.x - 3, p.y - 11, 6, 22); } }
  if (s.kind === "station") { const p = proj(s.x, terrainHeightAt(s.x, s.z) + 60, s.z); if (p) { ctx.strokeStyle = "#dfe8ee"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y + 40); ctx.lineTo(p.x, p.y - 26); ctx.stroke(); for (let i = 0; i < 3; i++) { const ang = t * 6 + i * 2.09; ctx.beginPath(); ctx.moveTo(p.x, p.y - 26); ctx.lineTo(p.x + Math.cos(ang) * 15, p.y - 26 + Math.sin(ang) * 15); ctx.stroke(); } } }
}
function drawLighthouse(ctx, proj, s, t) {
  const baseY = terrainHeightAt(s.x + 260, s.z - 180);
  const p = proj(s.x + 260, baseY, s.z - 180); if (!p) return;
  const h = clamp(p.scale * 150, 14, 190), w = h * 0.17;
  for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? "#c23b2e" : "#f4efe2"; const yy = p.y - (h / 5) * (i + 1); ctx.fillRect(p.x - w / 2 + i * 0.8, yy, w - i * 1.6, h / 5); }
  ctx.fillStyle = "#22303c"; ctx.fillRect(p.x - w * 0.42, p.y - h - h * 0.09, w * 0.84, h * 0.1);
  const beam = (Math.sin(t * 0.7) > 0 ? 1 : -1);
  const grad = ctx.createLinearGradient(p.x, p.y - h, p.x + beam * h * 2.6, p.y - h + h * 0.3);
  grad.addColorStop(0, "rgba(255,240,180,0.55)"); grad.addColorStop(1, "rgba(255,240,180,0)");
  ctx.fillStyle = grad; ctx.beginPath(); ctx.moveTo(p.x, p.y - h); ctx.lineTo(p.x + beam * h * 2.6, p.y - h - h * 0.12); ctx.lineTo(p.x + beam * h * 2.6, p.y - h + h * 0.42); ctx.closePath(); ctx.fill();
}
function drawVolcanoSmoke(ctx, proj, s, t) {
  const p = proj(s.x, s.peak + 30, s.z); if (!p) return;
  for (let i = 0; i < 7; i++) {
    const k = (t * 0.12 + i / 7) % 1;
    ctx.fillStyle = `rgba(210,205,200,${0.5 - k * 0.38})`;
    ctx.beginPath(); ctx.ellipse(p.x + k * 130, p.y - k * 120, 16 + k * 66, 11 + k * 34, 0, 0, 7); ctx.fill();
  }
  ctx.fillStyle = "#ff7a33"; ctx.beginPath(); ctx.ellipse(p.x, p.y + 6, clamp(p.scale * 60, 4, 60), clamp(p.scale * 16, 2, 16), 0, 0, 7); ctx.fill();
}

// ---- Runway: surface, threshold stripes, centreline, edge lights, windsock ----
export function drawRunway(ctx, proj, s, dusk) {
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading), rx = Math.cos(s.heading), rz = -Math.sin(s.heading);
  const L = s.length / 2, W = 26, y = terrainHeightAt(s.x, s.z) + 2.5;
  const corner = (along, side) => [s.x + fx * along + rx * side, y, s.z + fz * along + rz * side];
  const surf = { tarmac: "#3c444c", sand: "#e3cf96", grass: "#5d9448", salt: "#f2efe4", ash: "#5c5049", coral: "#d8c9a3" }[s.surface];
  poly3(ctx, proj, [corner(-L, -W), corner(L, -W), corner(L, W), corner(-L, W)], surf, "rgba(255,255,255,0.65)");
  // Threshold piano keys + centreline dashes.
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  for (const end of [-1, 1]) for (let i = -2; i <= 2; i++)
    poly3(ctx, proj, [corner(end * (L - 34), i * 9 - 3), corner(end * (L - 6), i * 9 - 3), corner(end * (L - 6), i * 9 + 3), corner(end * (L - 34), i * 9 + 3)], "rgba(255,255,255,0.92)");
  for (let d = -L + 70; d < L - 60; d += 64)
    poly3(ctx, proj, [corner(d, -2.2), corner(d + 34, -2.2), corner(d + 34, 2.2), corner(d, 2.2)], "rgba(255,240,180,0.9)");
  // Edge lights (bright at dusk) + windsock.
  for (let d = -L; d <= L; d += 78) for (const side of [-W - 5, W + 5]) {
    const c = corner(d, side); const p = proj(c[0], c[1] + 3, c[2]); if (!p) continue;
    ctx.fillStyle = dusk ? "#ffd977" : "#fff3c4";
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 3.4, 1.2, 5), 0, 7); ctx.fill();
  }
  const wp = proj(s.x + rx * 60, y, s.z + rz * 60);
  if (wp && wp.fwd < 3600) {
    const h = clamp(wp.scale * 44, 6, 58);
    ctx.strokeStyle = "#e8eef2"; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(wp.x, wp.y); ctx.lineTo(wp.x, wp.y - h); ctx.stroke();
    ctx.fillStyle = "#f07c28"; ctx.beginPath(); ctx.moveTo(wp.x, wp.y - h); ctx.lineTo(wp.x + h * 0.85, wp.y - h + h * 0.1); ctx.lineTo(wp.x, wp.y - h + h * 0.24); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffffff"; ctx.fillRect(wp.x + h * 0.3, wp.y - h + h * 0.03, h * 0.16, h * 0.15);
  }
}

// ---- Target rings: the contract line through the archipelago ----
export function ringPositions(sortie, from, to) {
  const rings = [];
  for (let i = 1; i <= sortie.rings; i++) {
    const k = i / (sortie.rings + 1);
    rings.push({
      x: from.x + (to.x - from.x) * k + Math.sin(i * 2.4) * 420,
      z: from.z + (to.z - from.z) * k + Math.cos(i * 1.9) * 420,
      y: 300 + (i % 3) * 130, r: 95, flown: false, heading: Math.atan2(to.x - from.x, to.z - from.z),
    });
  }
  return rings;
}
export function drawRings(ctx, proj, rings, t) {
  rings.forEach((ring, idx) => {
    const next = rings.findIndex((r) => !r.flown);
    const active = idx === next;
    const col = ring.flown ? "rgba(120,220,150,0.5)" : active ? "#ffd94d" : "rgba(255,180,80,0.75)";
    ctx.lineWidth = active ? 7 : 4; ctx.strokeStyle = col;
    ctx.shadowColor = col; ctx.shadowBlur = active ? 18 : 0;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 30; i++) {
      const ang = (i / 30) * Math.PI * 2;
      const p = proj(ring.x + Math.cos(ang) * ring.r * Math.cos(ring.heading), ring.y + Math.sin(ang) * ring.r, ring.z - Math.cos(ang) * ring.r * Math.sin(ring.heading));
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke(); ctx.shadowBlur = 0;
    const c = proj(ring.x, ring.y + ring.r + 46, ring.z);
    if (c && !ring.flown) { ctx.font = "bold 16px system-ui"; ctx.textAlign = "center"; ctx.fillStyle = "#fff2c0"; ctx.fillText(`RING ${idx + 1}`, c.x, c.y); }
    if (active) { // pulsing beacon pillar so the line reads from far away
      const b = proj(ring.x, 0, ring.z), top = proj(ring.x, ring.y + ring.r, ring.z);
      if (b && top) { ctx.strokeStyle = `rgba(255,217,77,${0.35 + 0.25 * Math.sin(t * 4)})`; ctx.lineWidth = 3; ctx.setLineDash([8, 8]); ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(top.x, top.y); ctx.stroke(); ctx.setLineDash([]); }
    }
  });
}

// ---- Storm fronts: towering dark anvils with rain shafts ----
export function drawStormFronts(ctx, proj, a, t) {
  for (const f of STORM_FRONTS) {
    const d = Math.hypot(a.x - f.x, a.z - f.z);
    if (d > 6800) continue;
    const base = proj(f.x, 60, f.z), top = proj(f.x, 1250, f.z);
    if (!base || !top) continue;
    const w = clamp(base.scale * f.radius * 1.05, 50, 520);
    const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
    grad.addColorStop(0, "rgba(46,56,68,0.92)"); grad.addColorStop(0.7, "rgba(66,78,90,0.85)"); grad.addColorStop(1, "rgba(120,140,150,0.35)");
    ctx.fillStyle = grad;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(top.x + (i - 2.5) * w * 0.19, top.y + Math.abs(i - 2.5) * w * 0.045, w * (0.3 - Math.abs(i - 2.5) * 0.035), w * 0.13, 0, 0, 7);
      ctx.fill();
    }
    // Rain shaft under the anvil.
    ctx.fillStyle = "rgba(150,180,200,0.30)";
    ctx.beginPath(); ctx.moveTo(top.x - w * 0.42, top.y + w * 0.1); ctx.lineTo(top.x + w * 0.42, top.y + w * 0.1);
    ctx.lineTo(base.x + w * 0.55, base.y); ctx.lineTo(base.x - w * 0.55, base.y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(200,225,245,0.5)"; ctx.lineWidth = 1.2;
    const rand = seededRand(Math.round(f.x));
    for (let i = 0; i < 26; i++) {
      const rx = top.x + (rand() - 0.5) * w * 0.9, ry = top.y + w * 0.12 + rand() * (base.y - top.y - w * 0.12);
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 7, ry + 20); ctx.stroke();
    }
    ctx.font = "bold 15px system-ui"; ctx.textAlign = "center"; ctx.fillStyle = "#ffd9a0";
    ctx.fillText(`⚠ ${f.name} · ${f.windKt} kt`, top.x, top.y - w * 0.16);
  }
}
export function drawRain(ctx, intensity, t) {
  if (intensity <= 0.03) return;
  ctx.strokeStyle = `rgba(205,230,250,${0.25 + intensity * 0.45})`; ctx.lineWidth = 1.4;
  const rand = seededRand(Math.floor(t * 24));
  const n = Math.round(intensity * 190);
  for (let i = 0; i < n; i++) {
    const x = rand() * VIEW_W, y = rand() * VIEW_H, len = 14 + rand() * 26;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - len * 0.28, y + len); ctx.stroke();
  }
}

// ---- The aircraft in chase view: high-wing bush plane on floats, banked ----
export function drawChaseAircraft(ctx, a, t) {
  const cx = VIEW_W / 2, cy = VIEW_H * 0.60;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-a.bank * 0.82); ctx.scale(1, 1 + a.pitch * 0.35);
  // Propeller blur disc ahead of the nose.
  ctx.fillStyle = "rgba(30,34,40,0.20)"; ctx.beginPath(); ctx.ellipse(0, -34, 62, 62, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = "rgba(240,240,240,0.35)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, -34, 62, 62, 0, 0, 7); ctx.stroke();
  // Wings with ailerons, struts and navigation lights.
  const wing = (side) => {
    const g = ctx.createLinearGradient(0, -52, 0, 6);
    g.addColorStop(0, "#f4f6f8"); g.addColorStop(1, "#b9c6d2");
    ctx.fillStyle = g; ctx.strokeStyle = "#54626e"; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 26, -46); ctx.lineTo(side * 268, -30); ctx.lineTo(side * 282, -8); ctx.lineTo(side * 30, 2); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#d2452e"; ctx.beginPath();
    ctx.moveTo(side * 196, -36); ctx.lineTo(side * 268, -30); ctx.lineTo(side * 282, -8); ctx.lineTo(side * 204, -12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(70,84,96,0.8)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(side * 34, 34); ctx.lineTo(side * 128, -22); ctx.stroke();
    ctx.fillStyle = side < 0 ? "#ff4444" : "#33dd77";
    ctx.beginPath(); ctx.arc(side * 278, -16, 5.5, 0, 7); ctx.fill();
    if (Math.sin(t * 5) > 0.6) { ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.beginPath(); ctx.arc(side * 278, -16, 3, 0, 7); ctx.fill(); }
  };
  wing(-1); wing(1);
  // Fuselage: shaded tube, cabin windows, cheatline, registration.
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, "#8fa4b5"); body.addColorStop(0.35, "#f7f9fb"); body.addColorStop(0.65, "#e3ebf2"); body.addColorStop(1, "#7d94a8");
  ctx.fillStyle = body; ctx.strokeStyle = "#4c5a66"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, 2, 47, 74, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#d2452e"; ctx.beginPath(); ctx.ellipse(0, 26, 45, 30, 0, 0, Math.PI); ctx.fill();
  ctx.fillStyle = "#17384f";
  ctx.beginPath(); ctx.ellipse(0, -40, 34, 17, 0, 0, 7); ctx.fill();
  ctx.fillStyle = "rgba(160,215,245,0.8)";
  ctx.beginPath(); ctx.ellipse(-13, -46, 15, 7, -0.15, 0, 7); ctx.fill();
  ctx.strokeStyle = "#4c5a66"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, -57); ctx.lineTo(0, -24); ctx.stroke();
  ctx.fillStyle = "#2c5a78";
  ctx.beginPath(); ctx.ellipse(-40, -16, 7, 13, 0.1, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(40, -16, 7, 13, -0.1, 0, 7); ctx.fill();
  ctx.font = "bold 15px system-ui"; ctx.textAlign = "center"; ctx.fillStyle = "#17384f";
  ctx.fillText("KST-14 · TIDELINE", 0, 20);
  // Tail fin + stabilisers.
  ctx.fillStyle = "#d2452e"; ctx.strokeStyle = "#7c2415";
  ctx.beginPath(); ctx.moveTo(-6, 44); ctx.lineTo(0, -2 + 78); ctx.lineTo(10, 76); ctx.lineTo(14, 46); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#f4f6f8";
  ctx.beginPath(); ctx.moveTo(-96, 62); ctx.lineTo(96, 62); ctx.lineTo(84, 80); ctx.lineTo(-84, 80); ctx.closePath(); ctx.fill(); ctx.stroke();
  // Floats + spreader bars (she lands on water and coral alike).
  for (const side of [-1, 1]) {
    ctx.strokeStyle = "#54626e"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(side * 26, 34); ctx.lineTo(side * 58, 86); ctx.moveTo(side * 26, 58); ctx.lineTo(side * 58, 86); ctx.stroke();
    const fg = ctx.createLinearGradient(0, 82, 0, 108);
    fg.addColorStop(0, "#f0f3f6"); fg.addColorStop(1, "#93a7b8");
    ctx.fillStyle = fg; ctx.strokeStyle = "#4c5a66"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(side * 60, 96, 17, 34, side * 0.06, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#d2452e"; ctx.fillRect(side * 60 - 16, 104, 32, 7);
  }
  ctx.restore();
}

// ---- Cockpit: glareshield, six-pack gauges, radio stack, yoke, nose + prop ----
export function drawCockpit(ctx, a, wind, sortie) {
  const top = VIEW_H * 0.545;
  // Nose + spinning prop through the windshield.
  ctx.fillStyle = "#c93a26"; ctx.beginPath(); ctx.ellipse(VIEW_W / 2, top + 26, 120, 58, 0, Math.PI, 7); ctx.fill();
  ctx.fillStyle = "rgba(25,30,36,0.16)"; ctx.beginPath(); ctx.ellipse(VIEW_W / 2, top - 58, 150, 150, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = "rgba(245,245,245,0.30)"; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(VIEW_W / 2, top - 58, 150, 150, 0, 0, 7); ctx.stroke();
  // Windshield pillars.
  ctx.fillStyle = "#1d2731";
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(120, 0); ctx.lineTo(300, top + 30); ctx.lineTo(0, top + 30); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(VIEW_W, 0); ctx.lineTo(VIEW_W - 120, 0); ctx.lineTo(VIEW_W - 300, top + 30); ctx.lineTo(VIEW_W, top + 30); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, VIEW_W, 26);
  // Panel.
  const panel = ctx.createLinearGradient(0, top, 0, VIEW_H);
  panel.addColorStop(0, "#2c3944"); panel.addColorStop(1, "#141d25");
  ctx.fillStyle = panel; ctx.fillRect(0, top + 22, VIEW_W, VIEW_H - top);
  ctx.fillStyle = "#0d141b"; ctx.fillRect(0, top + 22, VIEW_W, 10);
  const kt = a.speed / 0.514444, altFt = a.y * 3.281, hdg = headingDeg(a.heading);
  const gauges = [
    { label: "AIRSPEED kt", value: kt, min: 0, max: 180, fmt: (v) => Math.round(v) },
    { label: "ATTITUDE", value: a.bank * 57.3, min: -60, max: 60, fmt: (v) => Math.round(v) + "°", attitude: true },
    { label: "ALTIMETER ft", value: altFt % 10000, min: 0, max: 10000, fmt: () => Math.round(altFt).toLocaleString() },
    { label: "HEADING °", value: hdg, min: 0, max: 360, fmt: (v) => String(Math.round(v)).padStart(3, "0") },
    { label: "VERT SPEED fpm", value: clamp(a.vspeed * 196.85, -2000, 2000), min: -2000, max: 2000, fmt: (v) => Math.round(v) },
    { label: "RPM ×100", value: 6 + a.throttle * 21, min: 0, max: 30, fmt: (v) => (v * 100).toFixed(0) },
  ];
  gauges.forEach((g, i) => drawGauge(ctx, 235 + (i % 3) * 158, top + 82 + Math.floor(i / 3) * 118, 54, g, a));
  // Fuel + flap + gear annunciators.
  drawBarGauge(ctx, 800, top + 56, "FUEL %", a.fuel, a.fuel < 18 ? "#ff5544" : "#7dd87d");
  drawBarGauge(ctx, 800, top + 96, "FLAPS", a.flaps * 100, "#ffd94d");
  drawBarGauge(ctx, 800, top + 136, "THROTTLE", a.throttle * 100, "#6fc3ff");
  const lamps = [
    ["GEAR DOWN", a.gearDown, "#33dd77"], ["STALL", kt < 52 && a.airborne, "#ff4444"],
    ["RADIO", a.damage.radio < 60, "#ffd94d"], ["STORM", wind && wind.storm > 0.4, "#ff8844"],
  ];
  lamps.forEach(([label, on, col], i) => {
    const x = 800 + (i % 2) * 128, y = top + 178 + Math.floor(i / 2) * 34;
    ctx.fillStyle = on ? col : "#2a343e"; ctx.fillRect(x, y, 116, 26);
    ctx.font = "bold 13px system-ui"; ctx.textAlign = "center"; ctx.fillStyle = on ? "#10181f" : "#5c6a76";
    ctx.fillText(label, x + 58, y + 18);
  });
  // Radio stack with the clinic frequency.
  ctx.fillStyle = "#0a0f14"; ctx.fillRect(1100, top + 56, 150, 118);
  ctx.strokeStyle = "#3c4a56"; ctx.strokeRect(1100, top + 56, 150, 118);
  ctx.font = "bold 19px monospace"; ctx.textAlign = "left"; ctx.fillStyle = "#ffb84d";
  ctx.fillText("118.70", 1114, top + 88); ctx.fillStyle = "#7dd87d"; ctx.fillText("121.50", 1114, top + 118);
  ctx.font = "12px system-ui"; ctx.fillStyle = "#9fb4c4";
  ctx.fillText(sortie ? `${sortie.kind} · KST-14` : "KST-14", 1114, top + 142);
  ctx.fillText(wind ? `WIND ${Math.round(wind.speedKt)}kt G${Math.round(wind.gustKt)}` : "", 1114, top + 160);
  // Yoke, turned with the bank.
  ctx.save(); ctx.translate(688, top + 230); ctx.rotate(a.bank * 0.7);
  ctx.strokeStyle = "#0c1218"; ctx.lineWidth = 15; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-86, -18); ctx.quadraticCurveTo(0, 26, 86, -18); ctx.stroke();
  ctx.fillStyle = "#d2452e"; ctx.beginPath(); ctx.arc(0, 8, 17, 0, 7); ctx.fill();
  ctx.restore();
  // Placard.
  ctx.font = "bold 14px system-ui"; ctx.textAlign = "left"; ctx.fillStyle = "#cfe0ec";
  ctx.fillText("TIDELINE MEDEVAC", 30, top + 62);
  ctx.fillText("KST-14 · floats", 30, top + 84);
  ctx.font = "12px system-ui"; ctx.fillStyle = "#8fa6b8";
  ctx.fillText("Vso 48kt · Vfe 85kt", 30, top + 108);
  ctx.fillText("max crosswind 16kt", 30, top + 128);
}
function drawGauge(ctx, cx, cy, r, g, a) {
  ctx.fillStyle = "#0b1117"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
  ctx.strokeStyle = "#46545f"; ctx.lineWidth = 3; ctx.stroke();
  if (g.attitude) {
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r - 5, 0, 7); ctx.clip();
    ctx.translate(cx, cy); ctx.rotate(-a.bank); ctx.translate(0, a.pitch * 130);
    ctx.fillStyle = "#3d7ab5"; ctx.fillRect(-r, -r * 2, r * 2, r * 2);
    ctx.fillStyle = "#7a5a38"; ctx.fillRect(-r, 0, r * 2, r * 2);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(-r, -1.5, r * 2, 3);
    ctx.restore();
    ctx.strokeStyle = "#ffd94d"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 10, cy); ctx.moveTo(cx + 10, cy); ctx.lineTo(cx + 34, cy); ctx.stroke();
  } else {
    ctx.strokeStyle = "#c8d6e2"; ctx.lineWidth = 2;
    for (let i = 0; i <= 10; i++) {
      const ang = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * (r - 12), cy + Math.sin(ang) * (r - 12));
      ctx.lineTo(cx + Math.cos(ang) * (r - 5), cy + Math.sin(ang) * (r - 5)); ctx.stroke();
    }
    const k = clamp((g.value - g.min) / (g.max - g.min), 0, 1);
    const ang = Math.PI * 0.75 + k * Math.PI * 1.5;
    ctx.strokeStyle = "#ffd94d"; ctx.lineWidth = 4; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * (r - 14), cy + Math.sin(ang) * (r - 14)); ctx.stroke();
    ctx.fillStyle = "#e8eef2"; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, 7); ctx.fill();
  }
  ctx.font = "bold 10.5px system-ui"; ctx.textAlign = "center"; ctx.fillStyle = "#9fb4c4";
  ctx.fillText(g.label, cx, cy + r - 11);
  ctx.font = "bold 17px system-ui"; ctx.fillStyle = "#ffffff";
  ctx.fillText(String(g.fmt(g.value)), cx, cy + r * 0.52);
}
function drawBarGauge(ctx, x, y, label, pct, col) {
  ctx.font = "bold 12px system-ui"; ctx.textAlign = "left"; ctx.fillStyle = "#9fb4c4";
  ctx.fillText(`${label} ${Math.round(pct)}`, x, y - 5);
  ctx.fillStyle = "#0b1117"; ctx.fillRect(x, y, 230, 15);
  ctx.fillStyle = col; ctx.fillRect(x + 1, y + 1, 228 * clamp(pct, 0, 100) / 100, 13);
  ctx.strokeStyle = "#46545f"; ctx.strokeRect(x, y, 230, 15);
}
