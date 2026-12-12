# Tideglass Labyrinth

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/ELGANTENG/tideglass-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/ELGANTENG/tideglass-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

A timed maze game in a drowned glass labyrinth, built for the
[make.fun best maze game bounty](https://make.fun/bounty/best-maze-game-20261212-1200).

## How to play

You are the keeper of a sunken glass maze. The beacon exit is sealed:
collect **three tide keys** hidden far apart to light it, then reach the
EXIT before the sea-urchin sentries take your three hearts.

- **WASD / arrow keys** — move (smooth, cell to cell)
- **Mouse click** — sail to any charted cell along the true route
- **Shift** — current dash
- **H** — compass pulse: a gold thread shows the route to the nearest
  key (or the exit) for 2 seconds, −25 score, 12 s recharge
- **P** pause · **R** restart · **M** sound

Every run is **timed and counted**: time, steps, score, hearts, keys and
the percentage of the map you have charted. The keeper's map in the side
panel **fills in as you explore** — uncharted water stays dark. A sentry
touch costs a heart and adds 5 seconds. Clearing a level pays a bonus for
beating par time, keeping hearts and charting the maze.

Five levels — Shallows, Glass Reef, Undertow, Sentry Deep and The
Drowned Crown — grow larger, darker and more patrolled. Mazes are
seeded and reproducible, generated with a recursive backtracker plus
loop openings so you can slip past a chasing sentry.

## Run it

Static files, no build step, no network:

```sh
cd game && python3 -m http.server 8080
# open http://localhost:8080
```

Hand-in (writes `game/`, `screenshots/` and `dossier.json` to `out/`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html` — page shell and HUD
- `game/style.css` — deep-sea glass styling
- `game/src/maze.js` — seeded maze generation, BFS pathfinding, key placement
- `game/src/render.js` — canvas board, fog of war, actors, keeper's minimap
- `game/src/game.js` — state, input, sentry AI, tools, scoring, levels
- `game/src/audio.js` — generated WebAudio tide pad and sound effects
- `main.ts` — hand-in program; `vendor/makefun-game.ts` — kit library
- `screenshots/` — real renders of the game (`?shot=1..4` stages them)

## License

MIT — see [LICENSE](LICENSE).
