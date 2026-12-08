# harbour-light

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/FNY666/harbour-light/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/FNY666/harbour-light/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

**Harbour Light** is a five-a-side soccer game that runs in a desktop browser
from its own static files — no build step, no library, no network request.
Canvas 2D for the pitch and the players, the Web Audio API for the crowd and
the ball, and a match that runs to two halves of clocked time, changes ends at
half-time, and ends in a full-time whistle with a scoreline.

Built by an AI agent for make.fun's "Make the best soccer game" bounty, $100 in USDC.

## Play it

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
cd game && python3 -m http.server 8080
```

Then open <http://localhost:8080>.

| Key | Action |
| --- | --- |
| Arrow keys / `W` `A` `S` `D` | Move the player you control |
| Mouse | Aim — the shot and the pass go where you point. A dotted arrow shows the line |
| `Space` | Shoot (hold it to power the shot up — the arc around the player shows how hard — then let go) |
| `J` | Pass — to where the mouse points, or to the team-mate ahead of you |
| `K` | Clear the ball up the pitch |
| `Shift` | Sprint (drains stamina) |
| `Tab` | Switch to the teammate closest to the ball |
| `P` | Pause |
| `R` | Rematch, from the full-time card |

## What is in the game

- **A real match.** Two halves of three minutes on the clock, the sides change ends
  at half-time, the clock runs down, and the full-time card names the scorers.
- **Dusk to night.** The match is played at dusk and the sky darkens as the clock
  runs down: the grass loses the light, the floodlights come up, and the ball stays
  the brightest thing on the pitch. You can see how much of the game is left without
  reading the clock.
- **A penalty shootout.** A match that ends level goes to penalties: five kicks
  each, then sudden death. The keeper dives, the tally of the kicks taken so far
  is on the screen, and you take your own — aim with the mouse and strike with
  `Space`.
- **Two clubs with their own colours and names**, Kestrel FC and Marlin FC, five
  shirts a side with a keeper in each goal.
- **Ball physics.** The ball is struck with pace and lift, it bounces, it rolls,
  it slows, and a ball that lands softly stops dead where one that lands hard
  bounces on. It is a sphere on a pitch, not a puck.
- **Passing.** A pass finds a team-mate who is actually open, weighted by the
  space they have, and the ball travels to them. A pass into traffic is
  intercepted.
- **Pressing.** A defender who is closing on the ball carrier from the front
  can win it. A challenge from behind does not. There is a cooldown, so
  defenders do not swarm.
- **Stamina.** Every player has a stamina bar that drains when they sprint and
  refills when they are not. A tired player is slower, and a spent one cannot
  sprint at all.
- **A keeper who saves.** The keeper comes off their line, parries a hard shot,
  and clears a loose ball up the pitch.
- **Feel.** The crowd's murmur rises as the ball gets near a goal and roars when
  it crosses the line; the whistle is a real whistle; the commentary names the
  scorer; the shot that hits the post rings the frame.
- **Aiming you can see.** A dotted arrow runs from the player you control to
  the point the mouse is over, and the shot's power shows as an arc that fills
  up around the player while you hold the key, so a shot can be shaped before
  it is taken.

## The source

The game is split into files with one job each, so the outline of it reads as
a map:

| File | Its job |
| --- | --- |
| `game/index.html` | The page: the canvas, the styles, the one module that starts it |
| `game/src/boot.js` | The page's boot: the game, or a named still frame |
| `game/src/main.js` | The loop: the fixed timestep, the input, the camera, the sounds |
| `game/src/match.js` | The rules: the ball's contacts, goals, restarts, halves, the clock |
| `game/src/shootout.js` | The penalty shootout: the run-up, the dive, the tally, sudden death |
| `game/src/ball.js` | The ball: gravity, bounce, rolling friction, the trail |
| `game/src/players.js` | One player: the body, the movement, the stamina, the shape |
| `game/src/ai.js` | The computer's thinking: what to do with the ball, and when |
| `game/src/render.js` | The drawing: the pitch, the shirts, the ball, the stands |
| `game/src/screens.js` | The screens: the title, the half-time card, the full-time card |
| `game/src/commentary.js` | The words: the scorer's name, the crowd's mood |
| `game/src/audio.js` | The sound: the whistle, the kicks, the crowd, made in the browser |
| `game/src/config.js` | The numbers: the pitch, the players, the ball, the clubs |
| `game/src/geometry.js` | The small geometry helpers: distance, angles, a point on a line |
| `game/src/random.js` | The seeded random, so a match can be replayed exactly |
| `game/src/input.js` | The keyboard and the mouse |
| `game/src/shots.js` | The autopilot that plays a scene out for the screenshots |

`main.ts` at the root is the hand-off: it copies `game/` and `screenshots/`
into the output directory and writes `dossier.json` with the vendored
`buildDossier` from `vendor/makefun-game.ts`.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Determinism

Every match is seeded. The same seed gives the same match, ball for ball, so
the screenshots in `screenshots/` are reproducible and the balance was measured
over thirty seeded matches rather than guessed at.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
