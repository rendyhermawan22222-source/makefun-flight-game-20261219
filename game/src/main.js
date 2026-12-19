// TIDELINE MEDEVAC — main: contract board, fuel planner, storm decisions,
// HUD + route map, season log, debrief with flight-recorder readout, input.
// 14 sorties · 3 storm fronts · 18 refits · 20 feats · 9 named strips.
import { STRIPS, SORTIES, REFITS, FEATS, STORM_FRONTS, stripById, terrainHeightAt } from "./world-data.js";
import { createAircraftState, stepFlight, judgeTouchdown, applyLandingDamage, windAt, clamp, headingDeg, bearingTo, distNm, PARTS } from "./flight-model.js";
import { VIEW_W, VIEW_H, makeProjector, cameraFor, drawSkyAndSea, drawSeaGrid, drawIslands, drawRings, ringPositions, drawStormFronts, drawRain, drawChaseAircraft, drawCockpit } from "./render-scene.js";
import { createCareer, loadCareer, saveCareer, payForSortie, buyRefit, repairAll, repairBill, unlockFeats, seasonSummary } from "./career.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const params = new URLSearchParams(location.search);
const shot = params.get("shot");

let career = loadCareer() || createCareer();
let screen = "board";           // board | fly | log | debrief
let fuelChoice = 78;            // fuel planner percent
let aircraft = null, sortie = null, rings = [], wind = null;
let camMode = "chase", paused = false, message = "", messageT = 0;
let decision = null, decisionAsked = false, objectiveId = null;
let stats = null, debrief = null, buttons = [], keys = {}, mouse = { x: 640, y: 360, down: false };
let simT = 0, audio = null;

const currentSortie = () => SORTIES[Math.min(career.sortieIndex, SORTIES.length - 1)];
const duskFor = (s) => s && s.n >= 12;

// ---------- Sortie lifecycle ----------
function launchSortie() {
  sortie = currentSortie();
  const from = stripById(sortie.from), to = stripById(sortie.to);
  aircraft = createAircraftState(from, fuelChoice);
  aircraft.damage = { ...career.damage };
  rings = ringPositions(sortie, from, to);
  objectiveId = sortie.to; decision = null; decisionAsked = false;
  stats = { maxAltFt: 0, maxGroundKt: 0, startT: simT, newDamage0: totalDamage() };
  screen = "fly"; paused = false;
  say(`Sortie ${sortie.n}/14 · ${sortie.kind}: ${from.name} → ${to.name}. Throttle W, rotate with ↑ at 55 kt.`);
  beep(660, 0.12);
}
function totalDamage() { return Object.values(aircraft ? aircraft.damage : career.damage).reduce((s, v) => s + v, 0); }
function finishSortie(landed, judge, note) {
  const result = {
    landed, fpm: judge ? judge.fpm : 999, touchKt: judge ? judge.kt : 0,
    ringsFlown: rings.filter((r) => r.flown).length,
    fuelLeft: Math.round(aircraft.fuel), decision, maxBank: Math.round(aircraft.maxBank),
    maxAltFt: Math.round(stats.maxAltFt), maxGroundKt: Math.round(stats.maxGroundKt),
    lowTime: Math.round(aircraft.lowTime), newDamage: Math.round(totalDamage() - stats.newDamage0),
  };
  career.damage = { ...aircraft.damage };
  let pay = 0, feats = [];
  if (landed) {
    pay = payForSortie(career, sortie, result);
    if (objectiveId === sortie.to) career.sortieIndex = Math.min(career.sortieIndex + 1, SORTIES.length);
    feats = unlockFeats(career, sortie, result);
    career.log.push(`Sortie ${sortie.n} ${sortie.kind} ${stripById(sortie.from).name}→${stripById(sortie.to).name}: ${judge.grade}, ${judge.fpm} fpm, rings ${result.ringsFlown}/${sortie.rings}, fuel ${result.fuelLeft}%, +${pay} cr.`);
  } else {
    career.log.push(`Sortie ${sortie.n} ${sortie.kind}: ${note}. Repair bill ${repairBill(career)} cr. The contract stays open.`);
  }
  debrief = { result, judge, pay, feats, note, recorder: aircraft.recorder.slice(-14) };
  saveCareer(career);
  screen = "debrief";
  beep(landed ? 880 : 220, 0.25);
}
function say(text) { message = text; messageT = 7; }

// ---------- Per-frame flight update ----------
function updateFlight(dt) {
  if (paused || screen !== "fly") return;
  const roll = (keys.ArrowLeft || keys.KeyA ? -1 : 0) + (keys.ArrowRight || keys.KeyD ? 1 : 0)
    + (mouse.down ? clamp((mouse.x - VIEW_W / 2) / 320, -1, 1) : 0);
  const pitch = (keys.ArrowUp ? 1 : 0) + (keys.ArrowDown ? -1 : 0)
    + (mouse.down ? clamp((VIEW_H / 2 - mouse.y) / 260, -1, 1) : 0);
  const throttleDelta = (keys.KeyW ? 1 : 0) + (keys.KeyS ? -1 : 0);
  aircraft.flaps = keys.KeyF ? Math.min(1, aircraft.flaps + dt * 0.8) : aircraft.flaps;
  if (keys.KeyV) aircraft.flaps = Math.max(0, aircraft.flaps - dt * 0.8);
  aircraft.brake = !!keys.KeyB;
  const wasAirborne = aircraft.airborne;
  wind = stepFlight(aircraft, { pitch: clamp(pitch, -1, 1), roll: clamp(roll, -1, 1), throttleDelta }, sortie, career.refits, simT, dt);
  stats.maxAltFt = Math.max(stats.maxAltFt, aircraft.y * 3.281);
  stats.maxGroundKt = Math.max(stats.maxGroundKt, aircraft.speed / 0.514444 + wind.speedKt * 0.4);
  // Rings: fly through the contract line for the bonus.
  for (const ring of rings) {
    if (!ring.flown && Math.hypot(aircraft.x - ring.x, aircraft.y - ring.y, aircraft.z - ring.z) < ring.r) {
      ring.flown = true; say(`Ring ${rings.filter((r) => r.flown).length}/${sortie.rings} flown — contract line held.`); beep(990, 0.1);
    }
  }
  // Storm decision: the front forces a land / divert / press-on call.
  if (aircraft.airborne && !decisionAsked && wind.storm > 0.38) {
    decisionAsked = true; paused = true; screen = "fly";
    say("STORM FRONT — make the call: 1 land nearest · 2 divert around · 3 press on through.");
    beep(440, 0.3);
  }
  // Ground contact: touchdown judgement, crash, or a stop at the wrong strip.
  const groundY = terrainHeightAt(aircraft.x, aircraft.z) + 3;
  if (aircraft.y <= groundY) {
    aircraft.y = groundY;
    if (wasAirborne && aircraft.vspeed < -0.5) {
      const near = STRIPS.map((s) => ({ s, d: Math.hypot(aircraft.x - s.x, aircraft.z - s.z) })).sort((p, q) => p.d - q.d)[0];
      const onStrip = near.d < near.s.length * 0.62;
      const judge = judgeTouchdown(aircraft, near.s, career.refits);
      applyLandingDamage(aircraft, onStrip ? judge.hurt : judge.hurt + 30);
      aircraft.airborne = false; aircraft.vspeed = 0;
      if (!onStrip && judge.fpm > 420) return finishSortie(false, judge, `crashed short of ${near.s.name} at ${judge.fpm} fpm`);
      if (near.s.id === objectiveId) return finishSortie(true, judge, `delivered to ${near.s.name}`);
      if (decision === "land") return finishSortie(true, judge, `put down safely at ${near.s.name}; cargo goes by boat`);
      say(`Down at ${near.s.name} (${judge.grade}, ${judge.fpm} fpm) — not the destination. Throttle up and go again.`);
      aircraft.speed = Math.min(aircraft.speed, 16);
    } else { aircraft.vspeed = 0; if (aircraft.speed / 0.514444 < 40) aircraft.airborne = false; }
  }
  if (aircraft.fuel <= 0 && !aircraft.airborne && aircraft.speed < 2) finishSortie(false, null, "ran the tanks dry on the ground");
}
function makeDecision(choice) {
  decision = choice; paused = false;
  if (choice === "land") {
    const near = STRIPS.map((s) => ({ s, d: Math.hypot(aircraft.x - s.x, aircraft.z - s.z) })).sort((p, q) => p.d - q.d)[0];
    objectiveId = near.s.id;
    say(`Diverting to land at ${near.s.name} — half the risk, cargo by boat. Fly the approach.`);
  } else if (choice === "divert") {
    aircraft.heading += 0.85; // swing wide around the cell
    say("Diverting around the front — longer leg, late fee, whole aeroplane. Rejoin the ring line.");
  } else {
    say("Pressing on through the front — storm bonus if you land it. Watch radio, flaps and gusts.");
  }
  beep(740, 0.15);
}

// ---------- Drawing: flight scene + HUD ----------
function drawFlight() {
  const dusk = duskFor(sortie);
  const cam = cameraFor(aircraft, camMode);
  const proj = makeProjector(cam);
  wind = wind || windAt(aircraft.x, aircraft.z, sortie, simT);
  drawSkyAndSea(ctx, aircraft, wind, simT, dusk);
  drawSeaGrid(ctx, proj, aircraft, simT);
  drawStormFronts(ctx, proj, aircraft, simT);
  drawIslands(ctx, proj, aircraft, simT, dusk);
  drawRings(ctx, proj, rings, simT);
  drawObjectiveMarker(proj);
  if (camMode === "cockpit") drawCockpit(ctx, aircraft, wind, sortie);
  else drawChaseAircraft(ctx, aircraft, simT);
  drawRain(ctx, wind.rain, simT);
  drawHud();
  if (decisionAsked && !decision) drawDecisionPrompt();
  if (paused && decision) drawCenterBanner("PAUSED — P to resume · R restart sortie · M contract board");
}
function drawObjectiveMarker(proj) {
  const dest = stripById(objectiveId);
  const p = proj(dest.x, terrainHeightAt(dest.x, dest.z) + 210, dest.z);
  if (!p) return;
  ctx.fillStyle = "#ffd94d"; ctx.strokeStyle = "#7a5a00"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(p.x, p.y + 26); ctx.lineTo(p.x - 15, p.y); ctx.lineTo(p.x + 15, p.y); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.font = "bold 16px system-ui"; ctx.textAlign = "center"; ctx.fillStyle = "#fff2c0";
  ctx.fillText(`▼ ${dest.name} · ${distNm(aircraft, dest.x, dest.z).toFixed(1)} nm · brg ${String(bearingTo(aircraft, dest.x, dest.z)).padStart(3, "0")}°`, p.x, p.y - 10);
}
function drawHud() {
  const kt = Math.round(aircraft.speed / 0.514444), altFt = Math.round(aircraft.y * 3.281);
  const hdg = String(headingDeg(aircraft.heading)).padStart(3, "0");
  const vs = Math.round(aircraft.vspeed * 196.85);
  panel(14, 12, 1252, 64, "rgba(10,22,34,0.78)");
  ctx.textAlign = "left"; ctx.fillStyle = "#ffd94d"; ctx.font = "bold 19px system-ui";
  ctx.fillText(`TIDELINE MEDEVAC · Sortie ${sortie.n}/14 ${sortie.kind}`, 30, 40);
  ctx.fillStyle = "#d9ecf7"; ctx.font = "15px system-ui";
  ctx.fillText(`${stripById(sortie.from).name} → ${stripById(objectiveId).name} · ${sortie.cargo} · rings ${rings.filter((r) => r.flown).length}/${sortie.rings} · pay ${sortie.pay} cr`, 30, 63);
  const cells = [["ALT", `${altFt.toLocaleString()} ft`], ["SPD", `${kt} kt`], ["HDG", `${hdg}°`], ["V/S", `${vs > 0 ? "+" : ""}${vs} fpm`],
    ["FUEL", `${Math.round(aircraft.fuel)}%`], ["WIND", `${Math.round(wind.speedKt)}kt G${Math.round(wind.gustKt)}`], ["FLAPS", `${Math.round(aircraft.flaps * 100)}%`]];
  cells.forEach(([label, value], i) => {
    const x = 640 + i * 88;
    ctx.fillStyle = "#8fb8d4"; ctx.font = "bold 11px system-ui"; ctx.fillText(label, x, 34);
    ctx.fillStyle = label === "FUEL" && aircraft.fuel < 18 ? "#ff7766" : "#ffffff"; ctx.font = "bold 19px system-ui"; ctx.fillText(value, x, 60);
  });
  drawMiniMap(1052, 88, 214, 214);
  // Per-part damage strip, bottom-left (cockpit has its own annunciators).
  if (camMode !== "cockpit") { panel(14, 606, 330, 100, "rgba(10,22,34,0.72)");
  ctx.fillStyle = "#ffd94d"; ctx.font = "bold 13px system-ui"; ctx.fillText("AIRFRAME — per-part damage", 28, 628);
  PARTS.forEach((part, i) => {
    const x = 28 + (i % 3) * 106, y = 640 + Math.floor(i / 3) * 32, v = Math.round(aircraft.damage[part]);
    ctx.fillStyle = "#b9d2e4"; ctx.font = "12px system-ui"; ctx.fillText(`${part} ${v}%`, x, y);
    ctx.fillStyle = "#24313d"; ctx.fillRect(x, y + 5, 92, 8);
    ctx.fillStyle = v > 55 ? "#ff5544" : v > 25 ? "#ffb84d" : "#5fd35f"; ctx.fillRect(x, y + 5, 92 * v / 100, 8);
  }); }
  ctx.fillStyle = "rgba(10,22,34,0.72)"; ctx.fillRect(360, 676, 560, 30);
  ctx.fillStyle = "#d9ecf7"; ctx.font = "14px system-ui"; ctx.textAlign = "center";
  ctx.fillText("W/S throttle · ←→ bank · ↑↓ pitch · F/V flaps · B brake · C cockpit · P pause · mouse-drag steers", 640, 696);
  if (messageT > 0) drawCenterBanner(message);
  if (!aircraft.airborne && aircraft.speed < 3 && screen === "fly")
    drawCenterBanner(`On ${stripById(sortie.from).name} strip — W for full throttle, ↑ to rotate at 55 kt, F for flap. Crosswind ${sortie.crossKt} kt.`);
}
function drawMiniMap(x, y, w, h) {
  panel(x, y, w, h, "rgba(8,26,40,0.82)");
  ctx.fillStyle = "#ffd94d"; ctx.font = "bold 12px system-ui"; ctx.textAlign = "left";
  ctx.fillText("KESTREL ROUTE MAP", x + 10, y + 18);
  const mapX = (wx) => x + 14 + (wx + 5200) / 10400 * (w - 28);
  const mapY = (wz) => y + 28 + (wz + 9400) / 11800 * (h - 42);
  for (const f of STORM_FRONTS) {
    ctx.fillStyle = "rgba(120,140,160,0.45)";
    ctx.beginPath(); ctx.arc(mapX(f.x), mapY(f.z), f.radius / 10400 * (w - 28), 0, 7); ctx.fill();
    ctx.fillStyle = "#ffd9a0"; ctx.font = "10px system-ui"; ctx.fillText("⚠ front", mapX(f.x) - 18, mapY(f.z));
  }
  ctx.strokeStyle = "rgba(255,217,77,0.85)"; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
  ctx.beginPath();
  const from = stripById(sortie.from), to = stripById(sortie.to);
  ctx.moveTo(mapX(from.x), mapY(from.z));
  for (const r of rings) ctx.lineTo(mapX(r.x), mapY(r.z));
  ctx.lineTo(mapX(to.x), mapY(to.z)); ctx.stroke(); ctx.setLineDash([]);
  for (const s of STRIPS) {
    ctx.fillStyle = s.id === objectiveId ? "#ffd94d" : "#cfe6f2";
    ctx.beginPath(); ctx.arc(mapX(s.x), mapY(s.z), s.id === objectiveId ? 4.5 : 3, 0, 7); ctx.fill();
    ctx.font = "9px system-ui"; ctx.fillStyle = "#a9c8dc"; ctx.fillText(s.name, Math.min(mapX(s.x) + 5, x + w - 62), mapY(s.z) + 3);
  }
  // Own aircraft triangle, turned to heading.
  ctx.save(); ctx.translate(mapX(aircraft.x), mapY(aircraft.z)); ctx.rotate(aircraft.heading);
  ctx.fillStyle = "#ff6644"; ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(-5, -6); ctx.lineTo(5, -6); ctx.closePath(); ctx.fill(); ctx.restore();
}
function drawDecisionPrompt() {
  panel(320, 150, 640, 232, "rgba(24,16,8,0.92)");
  ctx.strokeStyle = "#ffb84d"; ctx.lineWidth = 3; ctx.strokeRect(320, 150, 640, 232);
  ctx.textAlign = "center"; ctx.fillStyle = "#ffb84d"; ctx.font = "bold 30px system-ui";
  ctx.fillText("⚠ STORM FRONT — MAKE THE CALL", 640, 192);
  ctx.fillStyle = "#f2e4c8"; ctx.font = "17px system-ui";
  ctx.fillText(`Wind ${Math.round(wind.speedKt)} kt gusting ${Math.round(wind.gustKt)} · rain ${Math.round(wind.rain * 100)}% · radio crackling, flaps icing.`, 640, 220);
  const opts = [
    ["1 — LAND NEAREST", "put her down, cargo by boat, half the glory"],
    ["2 — DIVERT AROUND", "swing wide, late fee, whole aeroplane"],
    ["3 — PRESS ON THROUGH", "storm bonus +110 cr if you land it"],
  ];
  opts.forEach(([title, sub], i) => {
    const y = 234 + i * 47;
    ctx.fillStyle = i === 2 ? "rgba(120,40,20,0.85)" : "rgba(40,60,80,0.85)";
    ctx.fillRect(360, y, 560, 40);
    ctx.fillStyle = "#ffffff"; ctx.font = "bold 19px system-ui"; ctx.fillText(title, 640, y + 20);
    ctx.fillStyle = "#c8d8e4"; ctx.font = "13px system-ui"; ctx.fillText(sub, 640, y + 36);
    buttons.push({ x: 360, y, w: 560, h: 40, action: () => makeDecision(["land", "divert", "press"][i]) });
  });
}
function drawCenterBanner(text) {
  ctx.font = "bold 17px system-ui";
  const w = Math.min(1120, ctx.measureText(text).width + 44);
  panel(640 - w / 2, 92, w, 40, "rgba(10,22,34,0.85)");
  ctx.fillStyle = "#ffe9b0"; ctx.textAlign = "center"; ctx.fillText(text, 640, 118);
}
function panel(x, y, w, h, fill) {
  ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = "rgba(150,200,230,0.35)"; ctx.lineWidth = 1.4; ctx.stroke();
}

// ---------- Contract board: route map, 14 sorties, fuel planner, 18 refits ----------
function drawBoard() {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, "#0e2c44"); g.addColorStop(0.6, "#14506e"); g.addColorStop(1, "#0a2236");
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Decorative archipelago silhouette along the bottom.
  ctx.fillStyle = "rgba(20,70,60,0.8)";
  for (let i = 0; i < 9; i++) { const x = i * 160 + 30; ctx.beginPath(); ctx.moveTo(x - 110, 720); ctx.quadraticCurveTo(x, 720 - 60 - (i % 3) * 34, x + 120, 720); ctx.fill(); }
  ctx.textAlign = "left"; ctx.fillStyle = "#ffd94d"; ctx.font = "bold 40px system-ui";
  ctx.fillText("TIDELINE MEDEVAC", 36, 54);
  ctx.fillStyle = "#eaf6ff"; ctx.font = "bold 19px system-ui";
  ctx.fillText("14 sorties · 3 storm fronts · 18 refits · 20 feats — bush-pilot career over the Kestrel Archipelago", 36, 84);
  const sum = seasonSummary(career);
  ctx.font = "16px system-ui"; ctx.fillStyle = "#bfe0f2";
  ctx.fillText(`Credits ${sum.credits} cr · sorties ${sum.sorties} · refits ${sum.refits} · feats ${sum.feats} · repair bill ${sum.repairBill} cr · KST-14 on floats`, 36, 110);
  drawBoardMap(36, 128, 400, 392);
  drawContractList(452, 128, 392, 392);
  drawRefitShop(860, 128, 384, 392);
  // Current contract + fuel planner + launch.
  const s = currentSortie(), from = stripById(s.from), to = stripById(s.to);
  panel(36, 536, 808, 150, "rgba(8,24,38,0.88)");
  ctx.fillStyle = "#ffd94d"; ctx.font = "bold 21px system-ui";
  ctx.fillText(career.sortieIndex >= SORTIES.length ? "SEASON COMPLETE — fly the mail run again for glory" :
    `NEXT CONTRACT ${s.n}/14 · ${s.kind}: ${from.name} → ${to.name}`, 56, 570);
  ctx.fillStyle = "#eaf6ff"; ctx.font = "16px system-ui";
  ctx.font = "15px system-ui"; ctx.fillText(`Cargo: ${s.cargo} · pay ${s.pay} cr (+90 rings, +70 greased, +110 storm) · wind ${s.windKt} kt, cross ${s.crossKt} kt · ${s.rings} rings`, 56, 598);
  ctx.fillStyle = "#bfe0f2"; ctx.fillText(`“${s.brief}”`, 56, 624);
  const legNm = distNm({ x: from.x, z: from.z }, to.x, to.z).toFixed(1);
  const burn = Math.round(legNm * 4.6 + 14);
  ctx.fillStyle = "#ffd94d"; ctx.font = "bold 16px system-ui";
  ctx.fillText(`FUEL PLANNER: leg ${legNm} nm · est. burn ${burn}% · loading ${fuelChoice}% ${fuelChoice < burn ? "⚠ SHORT — divert or splash" : fuelChoice > burn + 34 ? "(heavy: longer roll, worse climb)" : "(sensible reserve)"}`, 56, 648);
  button(56, 674, 54, 0, "− fuel", () => { fuelChoice = clamp(fuelChoice - 6, 24, 100); });
  button(118, 674, 54, 0, "+ fuel", () => { fuelChoice = clamp(fuelChoice + 6, 24, 100); });
  ctx.fillStyle = "#8fb8d4"; ctx.font = "13px system-ui";
  ctx.fillText("click refits to buy · L season log · Enter launch · damage carries between sorties until repaired", 190, 682);
  button(860, 536, 384, 66, `▶  LAUNCH SORTIE ${s.n}  (Enter)`, launchSortie, "#c93a26");
  button(860, 614, 186, 44, `🔧 Repair all (${repairBill(career)} cr)`, () => { if (repairAll(career)) saveCareer(career); else say(""); });
  button(1058, 614, 186, 44, "📖 Season log (L)", () => { screen = "log"; });
}
function drawBoardMap(x, y, w, h) {
  panel(x, y, w, h, "rgba(10,44,66,0.9)");
  ctx.fillStyle = "#ffd94d"; ctx.font = "bold 15px system-ui"; ctx.textAlign = "left";
  ctx.fillText("KESTREL ARCHIPELAGO — 9 strips, 3 fronts", x + 14, y + 24);
  const mapX = (wx) => x + 24 + (wx + 5200) / 10400 * (w - 48);
  const mapY = (wz) => y + 40 + (wz + 9400) / 11800 * (h - 58);
  for (const f of STORM_FRONTS) {
    ctx.fillStyle = "rgba(150,170,190,0.4)";
    ctx.beginPath(); ctx.arc(mapX(f.x), mapY(f.z), f.radius / 10400 * (w - 48), 0, 7); ctx.fill();
    ctx.fillStyle = "#ffd9a0"; ctx.font = "bold 11px system-ui";
    ctx.fillText(`⚠ ${f.name.split("'")[1]} ${f.windKt}kt`, mapX(f.x) - 52, mapY(f.z));
  }
  const s = currentSortie(), from = stripById(s.from), to = stripById(s.to);
  ctx.strokeStyle = "#ffd94d"; ctx.lineWidth = 2.6; ctx.setLineDash([7, 5]);
  ctx.beginPath(); ctx.moveTo(mapX(from.x), mapY(from.z)); ctx.lineTo(mapX(to.x), mapY(to.z)); ctx.stroke(); ctx.setLineDash([]);
  for (const st of STRIPS) {
    ctx.fillStyle = st.id === s.to ? "#ffd94d" : st.id === s.from ? "#ff8866" : "#eaf6ff";
    ctx.beginPath(); ctx.arc(mapX(st.x), mapY(st.z), st.id === s.to || st.id === s.from ? 6 : 4, 0, 7); ctx.fill();
    const lx = Math.min(mapX(st.x) + 8, x + w - 108);
    ctx.fillStyle = "#d9ecf7"; ctx.font = "bold 12px system-ui";
    ctx.fillText(st.name, lx, mapY(st.z) + 4);
    ctx.fillStyle = "#8fb8d4"; ctx.font = "10px system-ui";
    ctx.fillText(`${st.surface} ${st.length}m`, lx, mapY(st.z) + 17);
  }
}
function drawContractList(x, y, w, h) {
  panel(x, y, w, h, "rgba(8,24,38,0.88)");
  ctx.fillStyle = "#ffd94d"; ctx.font = "bold 15px system-ui"; ctx.textAlign = "left";
  ctx.fillText("SEASON CONTRACTS — 14 sorties", x + 14, y + 24);
  SORTIES.forEach((s, i) => {
    const yy = y + 48 + i * 24.4;
    const done = i < career.sortieIndex, next = i === career.sortieIndex;
    if (next) { ctx.fillStyle = "rgba(255,217,77,0.16)"; ctx.fillRect(x + 8, yy - 15, w - 16, 22); }
    ctx.font = next ? "bold 13.5px system-ui" : "13px system-ui";
    ctx.fillStyle = done ? "#6fae7d" : next ? "#ffe9b0" : "#b9d2e4";
    ctx.fillText(`${done ? "✓" : next ? "▶" : "·"} ${s.n}. ${s.kind} ${stripById(s.from).name}→${stripById(s.to).name}`, x + 14, yy);
    ctx.textAlign = "right"; ctx.fillText(`${s.pay}cr${s.storm >= 0 ? " ⚠" : ""}`, x + w - 14, yy); ctx.textAlign = "left";
  });
}
function drawRefitShop(x, y, w, h) {
  panel(x, y, w, h, "rgba(8,24,38,0.88)");
  ctx.fillStyle = "#ffd94d"; ctx.font = "bold 15px system-ui"; ctx.textAlign = "left";
  ctx.fillText(`WORKSHOP — 18 refits (own ${career.refits.size})`, x + 14, y + 24);
  REFITS.forEach((r, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const bx = x + 10 + col * (w / 2 - 4), by = y + 38 + row * 38.6, bw = w / 2 - 16;
    const owned = career.refits.has(r.id), afford = career.credits >= r.cost;
    ctx.fillStyle = owned ? "rgba(60,120,70,0.75)" : afford ? "rgba(36,64,88,0.9)" : "rgba(30,40,50,0.8)";
    ctx.beginPath(); ctx.roundRect(bx, by, bw, 34, 6); ctx.fill();
    ctx.fillStyle = owned ? "#c8f2c8" : "#eaf6ff"; ctx.font = "bold 11.5px system-ui";
    ctx.fillText(`${owned ? "✓ " : ""}${r.name}`, bx + 7, by + 15);
    ctx.fillStyle = "#9fc4dc"; ctx.font = "10.5px system-ui";
    ctx.fillText(owned ? r.desc : `${r.cost} cr · ${r.desc}`, bx + 7, by + 29);
    if (!owned) buttons.push({ x: bx, y: by, w: bw, h: 34, action: () => { if (buyRefit(career, r)) { saveCareer(career); beep(880, 0.1); } } });
  });
}
function button(x, y, w, h, label, action, color = "#24506e") {
  const bh = h || 26;
  ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y - (h ? 0 : 18), w, bh, 8); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.stroke();
  ctx.fillStyle = "#ffffff"; ctx.font = h > 50 ? "bold 21px system-ui" : "bold 15px system-ui"; ctx.textAlign = "center";
  ctx.fillText(label, x + w / 2, y - (h ? 0 : 18) + bh / 2 + (h > 50 ? 7 : 5));
  ctx.textAlign = "left";
  buttons.push({ x, y: y - (h ? 0 : 18), w, h: bh, action });
}

// ---------- Season log: damage, refits, feats, recorder, logbook ----------
function drawLog() {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, "#12283c"); g.addColorStop(1, "#0a1a28");
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "left"; ctx.fillStyle = "#ffd94d"; ctx.font = "bold 34px system-ui";
  ctx.fillText("SEASON LOG — TIDELINE MEDEVAC", 36, 52);
  const sum = seasonSummary(career);
  ctx.fillStyle = "#eaf6ff"; ctx.font = "17px system-ui";
  ctx.fillText(`Sorties ${sum.sorties} · credits ${sum.credits} cr · season pay ${sum.totalPay} cr · refits ${sum.refits} · feats ${sum.feats} · best landing ${sum.bestLandingFpm ?? "—"} fpm · repair bill ${sum.repairBill} cr`, 36, 82);
  // Damage panel.
  panel(36, 100, 392, 238, "rgba(8,24,38,0.9)");
  ctx.fillStyle = "#ffd94d"; ctx.font = "bold 16px system-ui"; ctx.fillText("AIRFRAME DAMAGE (per part)", 54, 128);
  PARTS.forEach((part, i) => {
    const yy = 152 + i * 30, v = Math.round(career.damage[part]);
    ctx.fillStyle = "#d9ecf7"; ctx.font = "14px system-ui"; ctx.fillText(part.toUpperCase(), 54, yy + 4);
    ctx.fillStyle = "#24313d"; ctx.fillRect(150, yy - 9, 200, 15);
    ctx.fillStyle = v > 55 ? "#ff5544" : v > 25 ? "#ffb84d" : "#5fd35f"; ctx.fillRect(150, yy - 9, 200 * v / 100, 15);
    ctx.fillStyle = "#ffffff"; ctx.fillText(`${v}%`, 360, yy + 4);
  });
  // Feats board.
  panel(444, 100, 800, 238, "rgba(8,24,38,0.9)");
  ctx.fillStyle = "#ffd94d"; ctx.font = "bold 16px system-ui"; ctx.fillText(`FEATS — ${career.feats.size}/20 unlocked`, 462, 128);
  FEATS.forEach((f, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 462 + col * 398, yy = 154 + row * 18.4, got = career.feats.has(f.id);
    ctx.font = got ? "bold 13px system-ui" : "13px system-ui";
    ctx.fillStyle = got ? "#ffe9b0" : "#7d97ab";
    ctx.fillText(`${got ? "★" : "☆"} ${f.name} — ${f.how}`, x, yy);
  });
  // Logbook + refits owned.
  panel(36, 354, 800, 286, "rgba(8,24,38,0.9)");
  ctx.fillStyle = "#ffd94d"; ctx.font = "bold 16px system-ui"; ctx.fillText("LOGBOOK", 54, 382);
  ctx.font = "14px system-ui";
  career.log.slice(-13).forEach((line, i) => {
    ctx.fillStyle = line.includes("★") ? "#ffe9b0" : "#cfe2ef";
    ctx.fillText(line.slice(0, 108), 54, 408 + i * 18.4);
  });
  panel(852, 354, 392, 286, "rgba(8,24,38,0.9)");
  ctx.fillStyle = "#ffd94d"; ctx.font = "bold 16px system-ui"; ctx.fillText(`REFITS FITTED (${career.refits.size}/18)`, 870, 382);
  ctx.font = "13.5px system-ui";
  REFITS.forEach((r, i) => {
    const owned = career.refits.has(r.id);
    ctx.fillStyle = owned ? "#c8f2c8" : "#93aec2";
    ctx.fillText(`${owned ? "✓" : "·"} ${r.name}`, 870, 406 + i * 13.2);
  });
  button(36, 656, 300, 44, "← Contract board (L / Esc)", () => { screen = "board"; });
  button(352, 656, 300, 44, `🔧 Repair all (${repairBill(career)} cr)`, () => { if (repairAll(career)) saveCareer(career); });
}
function drawDebrief() {
  drawFlightBackdropOnly();
  panel(240, 86, 800, 548, "rgba(8,24,38,0.94)");
  ctx.strokeStyle = "#ffd94d"; ctx.lineWidth = 2.4; ctx.strokeRect(240, 86, 800, 548);
  const d = debrief, r = d.result;
  ctx.textAlign = "center"; ctx.fillStyle = r.landed ? "#7dd87d" : "#ff8866"; ctx.font = "bold 36px system-ui";
  ctx.fillText(r.landed ? "✓ SORTIE DELIVERED" : "✗ SORTIE LOST", 640, 140);
  ctx.fillStyle = "#eaf6ff"; ctx.font = "18px system-ui";
  ctx.fillText(`Sortie ${sortie.n}/14 ${sortie.kind}: ${stripById(sortie.from).name} → ${stripById(sortie.to).name} · ${d.note}`, 640, 172);
  if (d.judge) ctx.fillText(`Touchdown: ${d.judge.grade} · ${d.judge.fpm} fpm · ${d.judge.kt} kt · alignment ${d.judge.alignDeg}°`, 640, 202);
  ctx.textAlign = "left"; ctx.font = "16px system-ui"; ctx.fillStyle = "#cfe2ef";
  const lines = [
    `Pay earned: +${d.pay} cr   (base ${sortie.pay} + ring/grease/storm/fumes bonuses)`,
    `Rings flown: ${r.ringsFlown}/${sortie.rings} · fuel remaining ${r.fuelLeft}% · max bank ${r.maxBank}° · max altitude ${r.maxAltFt.toLocaleString()} ft`,
    `Storm call: ${r.decision || "none needed"} · new damage ${r.newDamage}% · repair bill now ${repairBill(career)} cr · credits ${career.credits} cr`,
    d.feats.length ? `★ New feats: ${d.feats.join(" · ")}` : `Feats ${career.feats.size}/20 · refits ${career.refits.size}/18 · sorties done ${career.completed}/14`,
  ];
  lines.forEach((line, i) => ctx.fillText(line, 286, 242 + i * 28));
  ctx.fillStyle = "#ffd94d"; ctx.font = "bold 15px system-ui";
  ctx.fillText("FLIGHT RECORDER — last samples (alt ft / kt / hdg° / v/s fpm)", 286, 372);
  ctx.font = "13px monospace"; ctx.fillStyle = "#9fd8b0";
  d.recorder.forEach((s, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    ctx.fillText(`T-${String(d.recorder.length - i).padStart(2, "0")}s  ${String(s.altFt).padStart(6)} ft  ${String(s.kt).padStart(3)} kt  ${String(s.hdg).padStart(3, "0")}°  ${s.vs > 0 ? "+" : ""}${s.vs} fpm`, 286 + col * 380, 398 + row * 21);
  });
  button(400, 566, 480, 52, career.sortieIndex >= SORTIES.length ? "Season complete — contract board" : "→ Contract board: next sortie", () => { screen = "board"; }, "#c93a26");
}
function drawFlightBackdropOnly() {
  if (!aircraft) { ctx.fillStyle = "#0e2c44"; ctx.fillRect(0, 0, VIEW_W, VIEW_H); return; }
  const cam = cameraFor(aircraft, "chase"), proj = makeProjector(cam);
  drawSkyAndSea(ctx, aircraft, wind, simT, duskFor(sortie));
  drawSeaGrid(ctx, proj, aircraft, simT);
  drawIslands(ctx, proj, aircraft, simT, duskFor(sortie));
  drawChaseAircraft(ctx, aircraft, simT);
}

// ---------- Sound: engine-ish blips, no audio files ----------
function beep(freq, dur) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), gn = audio.createGain();
    o.frequency.value = freq; o.type = "sine";
    gn.gain.setValueAtTime(0.06, audio.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(gn).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch (e) { /* sound is optional */ }
}

// ---------- Input ----------
addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (decisionAsked && !decision && ["Digit1", "Digit2", "Digit3"].includes(e.code))
    makeDecision(["land", "divert", "press"][Number(e.code.slice(-1)) - 1]);
  else if (e.code === "KeyC" && screen === "fly") camMode = camMode === "chase" ? "cockpit" : "chase";
  else if (e.code === "KeyP" && screen === "fly") paused = !paused;
  else if (e.code === "KeyR" && screen === "fly") launchSortie();
  else if (e.code === "KeyM" && screen === "fly") { screen = "board"; }
  else if (e.code === "KeyL") screen = screen === "log" ? "board" : "log";
  else if (e.code === "Escape") screen = "board";
  else if (e.code === "Enter" && screen === "board") launchSortie();
  else if (e.code === "Enter" && screen === "debrief") screen = "board";
  else if (e.code === "Space" && screen === "fly" && aircraft) { say(`Radio: "Kestrel clinic, KST-14, ${Math.round(aircraft.y * 3.281)} ft, inbound ${stripById(objectiveId).name}."`); beep(520, 0.08); }
});
addEventListener("keyup", (e) => { keys[e.code] = false; });
canvas.addEventListener("pointermove", (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) / r.width * VIEW_W;
  mouse.y = (e.clientY - r.top) / r.height * VIEW_H;
});
canvas.addEventListener("pointerdown", (e) => {
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width * VIEW_W, y = (e.clientY - r.top) / r.height * VIEW_H;
  mouse.down = true; mouse.x = x; mouse.y = y;
  const hit = [...buttons].reverse().find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  if (hit) hit.action();
});
addEventListener("pointerup", () => { mouse.down = false; });

// ---------- Screenshot staging (?shot=1..4): dense deterministic frames ----------
function stageShot(n) {
  career = createCareer();
  career.credits = 1640; career.completed = 6; career.sortieIndex = 6; career.totalPay = 1980;
  career.refits = new Set(["engine1", "wing1", "gear1", "radio1", "gyro", "cargo"]);
  career.feats = new Set(["first", "grease", "cross", "rings", "whole", "five", "rich", "refit5"]);
  career.damage = { engine: 8, wing: 14, gear: 22, flaps: 6, radio: 18, fuel: 4 };
  career.bestLandingFpm = 64;
  career.log = [
    "Season opened at Harbourlight. The Kestrel mail contract is ours.",
    "Sortie 1 MAIL Harbourlight→Tern Cay: GREASED, 64 fpm, rings 2/2, fuel 61%, +320 cr.",
    "Sortie 2 MEDEVAC Tern Cay→Harbourlight: firm but honest, 180 fpm, rings 2/2, +350 cr.",
    "Sortie 3 LIGHT Harbourlight→Widow's Light: pressed through the Widowmaker, +460 cr.",
    "★ Feat unlocked: Threaded the Front",
    "Sortie 4 MAIL Widow's Light→Copra Bay: GREASED, 82 fpm, rings 2/2, +300 cr.",
    "Refit fitted: STOL cuff kit (−260 cr). stall 6 kt slower.",
    "Sortie 5 CARGO Copra Bay→Saltpan Flats: firm, 210 fpm, rings 3/3, +320 cr.",
    "Sortie 6 MEDEVAC Saltpan Flats→Reef Clinic: diverted around Salt Howler, +430 cr.",
    "★ Feat unlocked: Wise Divert",
  ];
  if (n === 2) { screen = "board"; return; }
  if (n === 4) { screen = "log"; return; }
  sortie = SORTIES[n === 1 ? 8 : 0]; // storm station run / sunny mail ring run
  const from = stripById(sortie.from), to = stripById(sortie.to);
  rings = ringPositions(sortie, from, to);
  objectiveId = sortie.to;
  stats = { maxAltFt: 2400, maxGroundKt: 132, startT: 0, newDamage0: 72 };
  aircraft = createAircraftState(from, 64);
  aircraft.damage = { ...career.damage };
  if (n === 1) {
    // Cockpit storm approach to Stormwatch, decision prompt up.
    camMode = "cockpit";
    aircraft.x = to.x - 980; aircraft.z = to.z + 1650;
    aircraft.y = 330; aircraft.heading = Math.atan2(to.x - aircraft.x, to.z - aircraft.z); aircraft.pitch = -0.05; aircraft.bank = 0.14;
    aircraft.speed = 118 * 0.514444; aircraft.vspeed = -3.4; aircraft.throttle = 0.62; aircraft.flaps = 0.5;
    aircraft.airborne = true; aircraft.fuel = 47;
    rings[0].flown = true; rings[1].flown = true;
    wind = { wx: -8, wz: 4, storm: 0.72, rain: 0.78, gustKt: 17, speedKt: 31 };
    decisionAsked = true; decision = null;
    say("STORM FRONT — make the call: 1 land nearest · 2 divert around · 3 press on through.");
  } else {
    // Chase view threading the ring line toward Reef Clinic.
    camMode = "chase";
    const ring = rings[0];
    const dirH = Math.atan2(ring.x - from.x, ring.z - from.z);
    aircraft.x = ring.x - Math.sin(dirH) * 1150; aircraft.z = ring.z - Math.cos(dirH) * 1150;
    aircraft.y = ring.y - 78; aircraft.heading = dirH;
    aircraft.pitch = 0.03; aircraft.bank = -0.22; aircraft.speed = 126 * 0.514444;
    aircraft.vspeed = 1.6; aircraft.throttle = 0.74; aircraft.flaps = 0.25; aircraft.airborne = true; aircraft.fuel = 58;
    wind = { wx: -3, wz: 1, storm: 0, rain: 0, gustKt: 3, speedKt: 9 };
    say("Ring line to Tern Cay — mail sacks aboard, exam papers for the village school. Crosswind 4 kt.");
  }
  screen = "fly";
}
if (shot) stageShot(Number(shot));

// ---------- Main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  simT += dt;
  if (messageT > 0) messageT -= dt;
  buttons = [];
  if (!shot) updateFlight(dt);
  if (screen === "board") drawBoard();
  else if (screen === "log") drawLog();
  else if (screen === "debrief") drawDebrief();
  else drawFlight();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
