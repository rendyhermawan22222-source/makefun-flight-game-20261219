// Flight model: throttle/turn discipline, stall, crosswind, gusts, fuel burn,
// per-part damage (engine/wing/gear/flaps/radio/fuel) and landing judgement.
import { terrainHeightAt, STORM_FRONTS } from "./world-data.js";

export const PARTS = ["engine", "wing", "gear", "flaps", "radio", "fuel"];
export const KT = 0.514444; // 1 knot in m/s

export function createAircraftState(strip, fuelPct) {
  const fx = Math.sin(strip.heading), fz = Math.cos(strip.heading);
  return {
    x: strip.x - fx * strip.length * 0.38, z: strip.z - fz * strip.length * 0.38,
    y: terrainHeightAt(strip.x, strip.z) + 3,
    heading: strip.heading, pitch: 0, bank: 0,
    speed: 0, vspeed: 0, throttle: 0, flaps: 0, gearDown: true, brake: false,
    fuel: fuelPct, // percent of tanks
    damage: { engine: 0, wing: 0, gear: 0, flaps: 0, radio: 0, fuel: 0 }, // 0..100
    airborne: false, crashed: false, landed: false,
    maxBank: 0, lowTime: 0, recorder: [], recT: 0,
  };
}
export function stallSpeedKt(refits) { return refits.has("wing1") ? 42 : 48; }
export function fuelBurnPerMin(throttle, refits) {
  const base = 0.55 + throttle * throttle * 2.6; // %/min: full power drinks
  return refits.has("tank") ? base * 0.72 : base;
}
// Wind at a point: trade wind + sortie crosswind + storm-front circulation/gusts.
export function windAt(x, z, sortie, t) {
  let wx = -3.2, wz = 1.4; // trades from the north-east
  if (sortie) { wx += sortie.crossKt * KT * 0.8; wz -= sortie.windKt * KT * 0.35; }
  let storm = 0, rain = 0, gust = 0;
  for (const f of STORM_FRONTS) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.radius) {
      const k = 1 - d / f.radius;
      storm = Math.max(storm, k); rain = Math.max(rain, f.rain * k);
      gust = Math.max(gust, f.gustKt * k);
      const ang = Math.atan2(z - f.z, x - f.x) + Math.PI / 2; // cyclonic swirl
      wx += Math.cos(ang) * f.windKt * KT * k; wz += Math.sin(ang) * f.windKt * KT * k;
    }
  }
  const gustNow = gust * Math.sin(t * 1.7 + x * 0.001) * Math.sin(t * 0.63 + z * 0.0013);
  return { wx, wz, storm, rain, gustKt: gust + gustNow, speedKt: Math.hypot(wx, wz) / KT };
}

// One physics step. controls: {pitch, roll, throttleDelta, flaps, brake}
export function stepFlight(a, controls, sortie, refits, t, dt) {
  const wind = windAt(a.x, a.z, sortie, t);
  const dmg = a.damage;
  a.throttle = clamp(a.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  if (a.fuel <= 0) a.throttle = 0;
  a.fuel = Math.max(0, a.fuel - fuelBurnPerMin(a.throttle, refits) * dt / 60 * (1 + dmg.fuel / 90));

  const power = a.throttle * (refits.has("engine1") ? 1.08 : 1) * (1 - dmg.engine / 160);
  const flapDrag = a.flaps * 0.16 * (1 - dmg.flaps / 200);
  const targetKt = a.airborne ? 38 + power * 118 - flapDrag * 60 : power * 92;
  const accel = (refits.has("prop") ? 0.55 : 0.38) * (a.airborne ? 1 : 1.5);
  a.speed += (targetKt * KT - a.speed) * Math.min(1, accel * dt);
  if (!a.airborne && a.brake) a.speed = Math.max(0, a.speed - 9 * dt);

  const speedKt = a.speed / KT;
  const authority = clamp(speedKt / 70, 0.12, 1) * (refits.has("wing2") ? 1.12 : 1) * (1 - dmg.wing / 220);
  a.bank += (controls.roll * 0.85 - a.bank) * Math.min(1, 2.6 * dt) * authority + wind.gustKt * 0.0016 * Math.sin(t * 2.3) * dt * 8;
  a.bank = clamp(a.bank, -1.05, 1.05);
  a.maxBank = Math.max(a.maxBank, Math.abs(a.bank) * 57.3);
  a.heading += Math.tan(a.bank) * 9.81 / Math.max(18, a.speed) * dt * (a.airborne ? 1 : 0.12);
  a.pitch += (controls.pitch * 0.34 - a.pitch) * Math.min(1, 2.2 * dt) * authority;
  a.pitch = clamp(a.pitch, -0.42, 0.46);

  const stall = stallSpeedKt(refits) - a.flaps * 7;
  const liftOk = speedKt > stall;
  if (!a.airborne && speedKt > stall + 6 && a.pitch > 0.05) { a.airborne = true; a.gearDown = a.gearDown; }
  const climb = a.airborne
    ? Math.sin(a.pitch) * a.speed * (liftOk ? 1 : 0.25) + (power - 0.52) * 7.5 - (liftOk ? 0 : 6.5) + wind.gustKt * 0.06 * Math.sin(t * 1.9)
    : 0;
  a.vspeed += (climb - a.vspeed) * Math.min(1, 1.8 * dt);

  const fx = Math.sin(a.heading), fz = Math.cos(a.heading);
  a.x += (fx * a.speed * Math.cos(a.pitch) + wind.wx * (a.airborne ? 1 : 0.15)) * dt;
  a.z += (fz * a.speed * Math.cos(a.pitch) + wind.wz * (a.airborne ? 1 : 0.15)) * dt;
  a.y += a.vspeed * dt;
  if (a.y < 420 && terrainHeightAt(a.x, a.z) < 4 && a.airborne) a.lowTime += dt;

  // Storm battering wears the airframe; radio dies first, then flaps ice up.
  if (wind.storm > 0.45 && a.airborne) {
    dmg.radio = Math.min(100, dmg.radio + dt * 0.55 * wind.storm);
    if (!refits.has("deice")) dmg.flaps = Math.min(100, dmg.flaps + dt * 0.4 * wind.storm);
    dmg.wing = Math.min(100, dmg.wing + dt * 0.22 * wind.storm);
  }
  // Flight recorder: one sample a second for the debrief replay readout.
  a.recT += dt;
  if (a.recT > 1) { a.recT = 0; a.recorder.push({ altFt: Math.round(a.y * 3.281), kt: Math.round(speedKt), hdg: headingDeg(a.heading), vs: Math.round(a.vspeed * 196.85) }); if (a.recorder.length > 900) a.recorder.shift(); }
  return wind;
}

// Judge a touchdown: sink rate, speed, alignment and surface decide the damage.
export function judgeTouchdown(a, strip, refits) {
  const fpm = Math.abs(a.vspeed * 196.85);
  const kt = a.speed / KT;
  const align = Math.abs(angleDiff(a.heading, strip.heading));
  const align2 = Math.min(align, Math.abs(Math.PI - align));
  let grade, hurt = 0;
  if (fpm < 90 && align2 < 0.22) { grade = "GREASED — barely a chirp"; hurt = 0; }
  else if (fpm < 260 && align2 < 0.4) { grade = "firm but honest"; hurt = 4; }
  else if (fpm < 520) { grade = "HARD arrival — the floats groaned"; hurt = 16; }
  else { grade = "CRASH landing — structure bent"; hurt = 42; }
  if (kt > 95) hurt += 14;
  if (align2 > 0.55) hurt += 18;
  if ((strip.surface === "sand" || strip.surface === "ash" || strip.surface === "coral") && !refits.has("gear1")) hurt += 5;
  if (refits.has("gear2")) hurt *= 0.6;
  if (refits.has("armor")) hurt *= 0.8;
  return { grade, fpm: Math.round(fpm), kt: Math.round(kt), alignDeg: Math.round(align2 * 57.3), hurt: Math.round(hurt) };
}
export function applyLandingDamage(a, hurt) {
  a.damage.gear = Math.min(100, a.damage.gear + hurt);
  a.damage.wing = Math.min(100, a.damage.wing + hurt * 0.45);
  a.damage.engine = Math.min(100, a.damage.engine + hurt * 0.3);
  a.damage.fuel = Math.min(100, a.damage.fuel + hurt * 0.35);
}
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function angleDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
export function headingDeg(h) { return Math.round(((180 - h * 57.3) % 360 + 360) % 360); } // 0 rad = southbound in world space
export function bearingTo(a, x, z) { return headingDeg(Math.atan2(x - a.x, z - a.z)); }
export function distNm(a, x, z) { return Math.hypot(x - a.x, z - a.z) / 1852; }
