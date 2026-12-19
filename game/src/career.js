// Career: credits, refit ownership, feat unlocking, the season log and saving.
// The season is fourteen sorties; every landing writes a line in the logbook.
import { REFITS, FEATS, SORTIES } from "./world-data.js";

export function createCareer() {
  return {
    credits: 420, sortieIndex: 0, refits: new Set(), feats: new Set(),
    log: ["Season opened at Harbourlight. The Kestrel mail contract is ours."],
    damage: { engine: 0, wing: 0, gear: 0, flaps: 0, radio: 0, fuel: 0 },
    completed: 0, totalPay: 0, bestLandingFpm: null,
  };
}
export function repairBill(career) {
  return Math.round(Object.values(career.damage).reduce((s, v) => s + v, 0) * 1.6);
}
export function payForSortie(career, sortie, result) {
  let pay = sortie.pay;
  if (result.ringsFlown === sortie.rings) pay += 90;            // ring bonus
  if (result.fpm < 90) pay += 70;                               // greased bonus
  if (result.decision === "press") pay += 110;                  // storm bonus
  if (result.decision === "divert") pay -= 40;                  // late, but alive
  if (result.fuelLeft < 10) pay += 50;                          // fumes bonus
  career.credits += pay; career.totalPay += pay; career.completed += 1;
  career.bestLandingFpm = career.bestLandingFpm === null ? result.fpm : Math.min(career.bestLandingFpm, result.fpm);
  return pay;
}
export function buyRefit(career, refit) {
  if (career.refits.has(refit.id) || career.credits < refit.cost) return false;
  career.credits -= refit.cost; career.refits.add(refit.id);
  career.log.push(`Refit fitted: ${refit.name} (−${refit.cost} cr). ${refit.desc}.`);
  return true;
}
export function repairAll(career) {
  const bill = repairBill(career);
  if (bill === 0 || career.credits < bill) return 0;
  career.credits -= bill;
  for (const k of Object.keys(career.damage)) career.damage[k] = 0;
  career.log.push(`Workshop: airframe repaired (−${bill} cr). She flies straight again.`);
  return bill;
}
// Check every feat condition after a sortie; returns newly unlocked feat names.
export function unlockFeats(career, sortie, result) {
  const got = [];
  const award = (id, ok) => { if (ok && !career.feats.has(id)) { career.feats.add(id); got.push(FEATS.find((f) => f.id === id).name); } };
  award("first", career.completed >= 1);
  award("grease", result.fpm < 90);
  award("cross", sortie.crossKt >= 10 && result.landed);
  award("storm", result.decision === "press" && result.landed);
  award("divert", result.decision === "divert" && result.landed);
  award("rings", result.ringsFlown === sortie.rings && sortie.rings > 0);
  award("fuel", result.fuelLeft < 10 && result.landed);
  award("gentle", sortie.kind === "MEDEVAC" && result.maxBank <= 25);
  award("night", sortie.n >= 12 && result.landed);
  award("whole", result.newDamage === 0 && result.landed);
  award("five", career.completed >= 5);
  award("ten", career.completed >= 10);
  award("season", career.completed >= SORTIES.length);
  award("rich", career.credits >= 1500);
  award("refit5", career.refits.size >= 5);
  award("refit10", career.refits.size >= 10);
  award("high", result.maxAltFt > 6000);
  award("low", result.lowTime > 30);
  award("fast", result.maxGroundKt > 160);
  award("slow", result.touchKt < 45 && result.landed);
  for (const name of got) career.log.push(`★ Feat unlocked: ${name}`);
  return got;
}
export function seasonSummary(career) {
  return {
    sorties: `${career.completed}/${SORTIES.length}`,
    credits: career.credits, totalPay: career.totalPay,
    refits: `${career.refits.size}/${REFITS.length}`,
    feats: `${career.feats.size}/${FEATS.length}`,
    bestLandingFpm: career.bestLandingFpm,
    repairBill: repairBill(career),
  };
}
export function saveCareer(career) {
  try {
    localStorage.setItem("tideline-medevac", JSON.stringify({
      credits: career.credits, sortieIndex: career.sortieIndex,
      refits: [...career.refits], feats: [...career.feats], log: career.log.slice(-60),
      damage: career.damage, completed: career.completed, totalPay: career.totalPay,
      bestLandingFpm: career.bestLandingFpm,
    }));
  } catch (e) { /* private mode: career lives in memory */ }
}
export function loadCareer() {
  try {
    const raw = localStorage.getItem("tideline-medevac");
    if (!raw) return null;
    const d = JSON.parse(raw); const c = createCareer();
    Object.assign(c, d); c.refits = new Set(d.refits); c.feats = new Set(d.feats);
    return c;
  } catch (e) { return null; }
}
