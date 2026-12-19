// TIDELINE MEDEVAC — world data: the Kestrel Archipelago, its nine named strips,
// fourteen career sorties, three storm fronts, eighteen refits and twenty feats.
// Every name, place and contract here is original to this game.

// ---- The nine strips of the Kestrel Archipelago (x east, z south, metres) ----
export const STRIPS = [
  { id: "harbour",  name: "Harbourlight",  x: 0,     z: 0,     heading: 0.35, length: 620, surface: "tarmac",  island: 1500, peak: 130, kind: "port",       note: "home base · clinic · fuel farm" },
  { id: "tern",     name: "Tern Cay",      x: 2600,  z: -2100, heading: 1.15, length: 430, surface: "sand",    island: 900,  peak: 55,  kind: "village",    note: "fishing village · short sand strip" },
  { id: "lighthouse", name: "Widow's Light", x: -2400, z: -2900, heading: 2.35, length: 380, surface: "grass", island: 760, peak: 210, kind: "lighthouse", note: "lighthouse rock · keeper + lamp oil" },
  { id: "salt",     name: "Saltpan Flats", x: 4300,  z: 900,   heading: 0.05, length: 780, surface: "salt",    island: 1700, peak: 40,  kind: "saltworks",  note: "salt pans · long white runway" },
  { id: "volcano",  name: "Cinder Peak",   x: -900,  z: -5600, heading: 1.75, length: 460, surface: "ash",     island: 1900, peak: 640, kind: "volcano",    note: "ash strip under the cone" },
  { id: "reef",     name: "Reef Clinic",   x: 3400,  z: -4800, heading: 2.85, length: 500, surface: "coral",   island: 1050, peak: 80,  kind: "clinic",     note: "island clinic · medevac pad" },
  { id: "copra",    name: "Copra Bay",     x: -4200, z: 1500,  heading: 0.95, length: 540, surface: "grass",   island: 1250, peak: 160, kind: "plantation", note: "copra plantation · grass strip" },
  { id: "stormwatch", name: "Stormwatch",  x: 1200,  z: -8200, heading: 0.55, length: 470, surface: "tarmac",  island: 980,  peak: 300, kind: "station",    note: "weather station · anemometer hill" },
  { id: "far",      name: "Last Lantern",  x: -3300, z: -8600, heading: 1.45, length: 410, surface: "sand",    island: 820,  peak: 95,  kind: "village",    note: "far village · lantern festival" },
];
export const stripById = (id) => STRIPS.find((s) => s.id === id);

// ---- Three named storm fronts that march across the archipelago ----
export const STORM_FRONTS = [
  { name: "Front KESTREL-1 'The Widowmaker'", x: -1500, z: -3400, radius: 2100, windKt: 34, gustKt: 18, rain: 0.9, drift: 0.55 },
  { name: "Front KESTREL-2 'Salt Howler'",    x: 3800,  z: -2600, radius: 1800, windKt: 29, gustKt: 15, rain: 0.7, drift: -0.4 },
  { name: "Front KESTREL-3 'Lantern Squall'", x: -2600, z: -7600, radius: 1600, windKt: 26, gustKt: 13, rain: 0.6, drift: 0.35 },
];

// ---- Fourteen career sorties: mail, medevac, rescue, lighthouse, clinic runs ----
export const SORTIES = [
  { n: 1,  from: "harbour", to: "tern",       kind: "MAIL",     cargo: "mail sacks + exam papers",   pay: 180, windKt: 8,  crossKt: 4,  storm: -1, rings: 2, brief: "First light mail run. Mind the crosswind off the reef." },
  { n: 2,  from: "tern",    to: "harbour",    kind: "MEDEVAC",  cargo: "fisherman, broken arm",      pay: 260, windKt: 11, crossKt: 7,  storm: -1, rings: 2, brief: "Gentle turns — your patient feels every bank." },
  { n: 3,  from: "harbour", to: "lighthouse", kind: "LIGHT",    cargo: "lamp oil + keeper's relief", pay: 240, windKt: 14, crossKt: 9,  storm: 0,  rings: 3, brief: "The Widowmaker is nosing toward the rock. Decide early." },
  { n: 4,  from: "lighthouse", to: "copra",   kind: "MAIL",     cargo: "seed copra + letters",       pay: 210, windKt: 10, crossKt: 5,  storm: -1, rings: 2, brief: "Plantation grass strip, soft after rain." },
  { n: 5,  from: "copra",   to: "salt",       kind: "CARGO",    cargo: "salt-works pump part",       pay: 230, windKt: 12, crossKt: 6,  storm: -1, rings: 3, brief: "Long white runway — don't flare into the glare." },
  { n: 6,  from: "salt",    to: "reef",       kind: "MEDEVAC",  cargo: "clinic blood cooler",        pay: 340, windKt: 16, crossKt: 11, storm: 1,  rings: 3, brief: "Salt Howler sits on the route. Land, divert, or thread it." },
  { n: 7,  from: "reef",    to: "volcano",    kind: "RESCUE",   cargo: "geologist off the ash",      pay: 380, windKt: 15, crossKt: 10, storm: -1, rings: 4, brief: "Ash strip, rotor off the cone. Speed discipline." },
  { n: 8,  from: "volcano", to: "harbour",    kind: "CARGO",    cargo: "obsidian samples",           pay: 300, windKt: 13, crossKt: 8,  storm: -1, rings: 3, brief: "Heavy crates aft — watch the stall margin." },
  { n: 9,  from: "harbour", to: "stormwatch", kind: "STATION",  cargo: "barograph + batteries",      pay: 420, windKt: 19, crossKt: 13, storm: 0,  rings: 4, brief: "Straight into the Widowmaker's teeth. Fuel planner matters." },
  { n: 10, from: "stormwatch", to: "far",     kind: "MEDEVAC",  cargo: "midwife to Last Lantern",    pay: 460, windKt: 17, crossKt: 12, storm: 2,  rings: 4, brief: "Lantern Squall between you and the far village." },
  { n: 11, from: "far",     to: "lighthouse", kind: "LIGHT",    cargo: "new lens crate, fragile",    pay: 440, windKt: 15, crossKt: 9,  storm: -1, rings: 4, brief: "A lens worth a year's pay. Feather the touchdown." },
  { n: 12, from: "lighthouse", to: "reef",    kind: "MEDEVAC",  cargo: "keeper's wife, fever",       pay: 520, windKt: 20, crossKt: 14, storm: 1,  rings: 5, brief: "Night coming, Salt Howler rising. The clinic is waiting." },
  { n: 13, from: "reef",    to: "stormwatch", kind: "RESCUE",   cargo: "downed glider pilot",        pay: 560, windKt: 21, crossKt: 15, storm: 0,  rings: 5, brief: "Find the ring line through the front, or go around." },
  { n: 14, from: "stormwatch", to: "harbour", kind: "SEASON",   cargo: "the season mail + everyone", pay: 800, windKt: 22, crossKt: 16, storm: 2,  rings: 6, brief: "Last sortie of the season. Bring her home whole." },
];

// ---- Eighteen refits bought with sortie pay between flights ----
export const REFITS = [
  { id: "engine1", name: "Overhauled cylinders", cost: 220, slot: "engine", desc: "+8% climb power" },
  { id: "engine2", name: "Turbo-normaliser",     cost: 520, slot: "engine", desc: "power holds in thin air" },
  { id: "prop",    name: "Three-blade prop",     cost: 340, slot: "engine", desc: "quicker throttle answer" },
  { id: "wing1",   name: "STOL cuff kit",        cost: 260, slot: "wing",   desc: "stall 6 kt slower" },
  { id: "wing2",   name: "Vortex generators",    cost: 300, slot: "wing",   desc: "ailerons bite in gusts" },
  { id: "flaps",   name: "Fowler flap tracks",   cost: 280, slot: "flaps",  desc: "steeper, slower approaches" },
  { id: "gear1",   name: "Tundra tyres",         cost: 190, slot: "gear",   desc: "soft strips forgive you" },
  { id: "gear2",   name: "Float strut braces",   cost: 240, slot: "gear",   desc: "hard arrivals bend less" },
  { id: "tank",    name: "Belly ferry tank",     cost: 360, slot: "fuel",   desc: "+45 min endurance" },
  { id: "fuelpump",name: "Boost pump pair",      cost: 210, slot: "fuel",   desc: "no vapour lock in climbs" },
  { id: "radio1",  name: "HF radio + whip aerial", cost: 230, slot: "radio", desc: "storm calls come earlier" },
  { id: "radio2",  name: "Weather radar pod",    cost: 610, slot: "radio",  desc: "fronts painted on the map" },
  { id: "gyro",    name: "Attitude gyro",        cost: 270, slot: "panel",  desc: "horizon you can trust in rain" },
  { id: "gps",     name: "Moving-map GPS",       cost: 450, slot: "panel",  desc: "route line + ring bearings" },
  { id: "deice",   name: "Prop de-ice boots",    cost: 320, slot: "wing",   desc: "fronts ice you slower" },
  { id: "cargo",   name: "Medevac litter rails",  cost: 200, slot: "cabin",  desc: "patients ride gentler" },
  { id: "lights",  name: "LED strip lights kit", cost: 170, slot: "panel",  desc: "dusk strips light up early" },
  { id: "armor",   name: "Sump guard plate",     cost: 180, slot: "gear",   desc: "coral and ash bounce off" },
];

// ---- Twenty feats: the season's honour board ----
export const FEATS = [
  { id: "first",    name: "First Mail Away",        how: "complete sortie 1" },
  { id: "grease",   name: "Greased It",             how: "touch down under 90 fpm" },
  { id: "cross",    name: "Crosswind Artist",       how: "land with 10+ kt across" },
  { id: "storm",    name: "Threaded the Front",     how: "press on through a storm and land" },
  { id: "divert",   name: "Wise Divert",            how: "divert around a front and still deliver" },
  { id: "rings",    name: "Ring Runner",            how: "fly every ring on one sortie" },
  { id: "fuel",     name: "Fumes and Faith",        how: "land with under 10% fuel" },
  { id: "gentle",   name: "Medevac Hands",          how: "medevac with bank never over 25°" },
  { id: "night",    name: "Lantern Arrival",        how: "finish a dusk sortie" },
  { id: "whole",    name: "Brought Her Home Whole", how: "zero new damage" },
  { id: "five",     name: "Five Sorties Logged",    how: "complete 5 sorties" },
  { id: "ten",      name: "Ten Sorties Logged",     how: "complete 10 sorties" },
  { id: "season",   name: "Season Complete",        how: "fly all 14 sorties" },
  { id: "rich",     name: "Solvent Pilot",          how: "hold 1,500 credits at once" },
  { id: "refit5",   name: "Workshop Regular",       how: "own 5 refits" },
  { id: "refit10",  name: "Rebuilt by Hand",        how: "own 10 refits" },
  { id: "high",     name: "Over the Cone",          how: "climb above 6,000 ft" },
  { id: "low",      name: "Wave-Top Runner",        how: "30 s below 200 ft over water" },
  { id: "fast",     name: "Tailwind Merchant",      how: "groundspeed over 160 kt" },
  { id: "slow",     name: "STOL Saint",             how: "touch down under 45 kt" },
];

// ---- Terrain: island cones over a warm sea, deterministic and recognisable ----
export function terrainHeightAt(x, z) {
  let h = 0;
  for (const s of STRIPS) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < s.island) {
      const t = 1 - d / s.island;
      h = Math.max(h, s.peak * t * t * (3 - 2 * t));
    }
  }
  // Flatten a bench around each strip so runways sit on level ground.
  for (const s of STRIPS) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < s.length * 0.85) h = Math.min(h, 14 + d * 0.01);
  }
  return h;
}
export function nearestStrip(x, z) {
  let best = STRIPS[0], bd = Infinity;
  for (const s of STRIPS) { const d = Math.hypot(x - s.x, z - s.z); if (d < bd) { bd = d; best = s; } }
  return { strip: best, dist: bd };
}
// Deterministic scatter (trees, houses) so every render agrees.
export function seededRand(seed) { let a = seed >>> 0; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }
