// The page: it starts the game, and it can also be asked for a still frame of a named scene,
// which is how the screenshots are taken.

import { startGame } from './main.js';
import { stageShot } from './shots.js';
import { createMatch, stepMatch } from './match.js';
import { drawGame, drawSidePanel } from './render.js';
import { PITCH, targetGoalX } from './config.js';
import { SCREEN, drawFullTime, drawTitle } from './screens.js';
import { scorerLines } from './commentary.js';

const canvas = document.getElementById('game');
const boot = document.getElementById('boot');
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);
const scene = params.get('shot');

if (scene) {
  // A still frame: the scene is played forward with the autopilot and then drawn once.
  drawScene(scene, params.get('seed') ? Number(params.get('seed')) : 1);
} else {
  if (boot) boot.remove();
  const game = startGame(canvas, { seed: 1 });
  // The screen readers get told what is going on.
  status.textContent = 'Harbour Light: the match is ready. Press Space to kick off.';
  globalThis.__harbourLight = game;
}

/** Play a named scene forward and draw it once. */
function drawScene(name, seed) {
  const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || globalThis.innerWidth;
  const h = canvas.clientHeight || globalThis.innerHeight;
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

  const { state, screen } = stageShot(name, seed);
  // The still frames carry the same feedback the live game does: the aim arrow from the
  // controlled player and the power of the shot being struck.
  const opts = { aim: null, charge: 0 };
  if (screen === 'play' && state.controlled) {
    // The aim arrow follows the mouse when the mouse is on the pitch, and otherwise points
    // at the goal the player is attacking.
    const so = state.shootout;
    if (so && so.taker) {
      // In a shootout the arrow comes from the taker and points at the goal they are
      // taking the penalty at.
      opts.aim = { x: targetGoalX(state, so.turn), y: PITCH.height / 2 + (so.aim.y - PITCH.height / 2) };
    } else {
      opts.aim = { x: targetGoalX(state, state.controlled.team), y: PITCH.height / 2 };
    }
    const p = so && so.taker ? so.taker : state.controlled;
    opts.charge = p.action === 'shoot' ? (p.charge ?? 0) : 0;
  }
  drawGame(ctx, state, w, h, 12.5, opts);
  // The panel with the player's stamina and the match's numbers is on the screen while
  // the game is being played, so the still frames carry it too.
  if (screen === 'play') drawSidePanel(ctx, state, w, h, true);

  if (screen === 'title') {
    drawTitle(ctx, state, w, h, 12.5);
  } else if (screen === 'full') {
    drawFullTime(ctx, state, w, h, scorerLines(state), 12.5);
  }

  if (boot) boot.remove();
  // The frame is ready: the screenshot script waits for this.
  document.body.dataset.shotReady = '1';
}
