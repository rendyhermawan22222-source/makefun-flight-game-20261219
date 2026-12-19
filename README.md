# makefun-flight-game-20261219

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/rendyhermawan22222-source/makefun-flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/rendyhermawan22222-source/makefun-flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**TIDELINE MEDEVAC: 14 sorties, 3 storm fronts, 18 refits, 20 feats — bush-pilot career over the Kestrel Archipelago.**

You fly KST-14, a high-wing bush plane on floats, for the island mail-and-medevac
contract: fourteen counted sorties (mail, medevac, rescue, lighthouse and clinic
runs) between nine named strips — Harbourlight, Tern Cay, Widow's Light, Saltpan
Flats, Cinder Peak, Reef Clinic, Copra Bay, Stormwatch and Last Lantern. Three
named storm fronts (the Widowmaker, the Salt Howler, the Lantern Squall) march
across the route and force a land / divert / press-on call. A fuel planner, ring
lines, crosswind landings, per-part damage (engine, wing, gear, flaps, radio,
fuel), a workshop of 18 refits, 20 feats, a season logbook and a flight-recorder
debrief turn every sortie into decisions.

## Run it

```sh
# Play: serve game/ with any static server, then open it in desktop Chrome
python3 -m http.server 8080 --directory game
# open http://localhost:8080

# Hand in (Node 22): copies game/ + screenshots/ to /output and writes dossier.json
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

No network requests, no libraries, no build step: hand-rolled canvas 3D
(`game/src/render-scene.js`), a flight model with stall, gusts and crosswind
(`game/src/flight-model.js`), career/refits/feats (`game/src/career.js`) and the
archipelago data (`game/src/world-data.js`). Screenshot staging: `?shot=1..4`
(cockpit storm decision, contract board + route map, chase ring approach,
season log + damage + feats).

## Controls

- **W/S** throttle · **←/→ or A/D** bank · **↑/↓** pitch · mouse-drag also steers
- **F/V** flaps down/up · **B** brake · **C** cockpit/chase camera
- **1/2/3** storm call: land nearest / divert around / press on through
- **Space** radio call · **P** pause · **R** restart sortie · **M** contract board · **L** season log
- On the contract board: click refits to buy, set fuel with the planner, Enter to launch

## Systems

14 sorties with briefs, cargo and pay bonuses (rings, greased landing, storm,
fumes) · 3 storm fronts with wind, gusts, rain, radio/flap icing · fuel planner
with leg burn estimate and heavy-fuel penalty · crosswind + alignment + sink-rate
touchdown judgement · per-part damage carried between sorties until repaired ·
18 refits that change the flight model · 20 feats · season logbook · flight
recorder readout · cockpit six-pack gauges, annunciators and radio stack ·
route map with fronts, ring line and own-ship · career saved in localStorage.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
