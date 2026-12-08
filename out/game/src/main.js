// The main loop: the game reads the keyboard, steps the match and draws the world.

import { KICK, MATCH, PITCH, PLAYER, attacksRight, targetGoalX } from './config.js';
import { createRandom } from './random.js';
import { createInput, KEYMAP } from './input.js';
import { createAudio } from './audio.js';
import { commentate, scorerLines } from './commentary.js';
import { createMatch, clubOf, EVENT, PHASE, stepMatch, switchControlled } from './match.js';
import { drawGame, drawSidePanel, layoutFor, project } from './render.js';
import { SCREEN, drawFullTime, drawHalfTime, drawTitle } from './screens.js';
import { dist } from './geometry.js';

const FIXED_STEP = 1 / 120;

/**
 * How nervous the crowd is, from 0 to 1. The ball's distance to the nearer goal sets it: the
 * closer the ball is to a goalmouth, the louder the murmur gets.
 */
function crowdNerve(state) {
  const ball = state.ball;
  const toLeft = Math.min(ball.x, PITCH.width - ball.x);
  // Twenty-five metres out the crowd is quiet; inside the penalty area it is loud.
  const range = 25;
  if (toLeft >= range) return 0;
  return Math.min(1, 1 - toLeft / range);
}

export function startGame(canvas, options = {}) {
  const ctx = canvas.getContext('2d');
  const input = createInput(canvas.ownerDocument.defaultView ?? globalThis);
  const audio = createAudio();
  const seed = options.seed ?? 1;
  const random = createRandom(seed);

  let state = createMatch(seed);
  let screen = SCREEN.TITLE;
  let paused = false;
  let accumulator = 0;
  let lastTime = 0;
  let running = true;
  let previousEvent = null;
  let commentary = '';
  let commentaryTimer = 0;
  // How long the shoot key has been held, which is how hard the shot is.
  let shootHold = 0;
  let charge = 0;
  // The decisions the human has made and that are still waiting to be played: each one
  // fires once, when the player is near the ball.
  const pending = [];

  /** Fit the canvas to the window and return the size we draw at. */
  function resize() {
    const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || globalThis.innerWidth;
    const h = canvas.clientHeight || globalThis.innerHeight;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { width: w, height: h };
  }

  let size = resize();
  const onResize = () => {
    size = resize();
  };
  globalThis.addEventListener('resize', onResize);

  /**
   * The input for the human's player, read from the keyboard and the mouse.
   *
   * A press is a decision, not a state: holding the shoot key does not shoot the ball
   * again every tick of the loop, and the pass and the clear each fire once. A decision
   * waits until the player is near enough to the ball for it to mean something, so a
   * press that is a moment early is not lost.
   */
  function humanInput() {
    const move = input.move();
    const p = state.controlled;
    const result = {
      x: move.x,
      y: move.y,
      sprint: input.sprint(),
      // A player who is not doing anything else is carrying the ball: the rules put the
      // ball at their feet only when they are carrying it, so a human who is simply
      // running with the ball has to say so.
      action: 'carry',
      aim: p ? p.aim : { x: 0, y: 0 },
    };
    if (!p) return result;

    // A penalty: the human strikes it when they press the key, from wherever they aim.
    if (state.phase === PHASE.SHOOTOUT) {
      const next = pending[0];
      if (next && next.action === 'shoot') {
        pending.shift();
        result.action = 'shoot';
        result.aim = penaltyAim();
        result.charge = next.charge;
      }
      return result;
    }

    // The decisions that are waiting: the oldest one first.
    if (pending.length > 0) {
      const near = dist(p.x, p.y, state.ball.x, state.ball.y) < PLAYER.controlRadius + 2.4;
      const next = pending[0];
      next.wait -= FIXED_STEP;
      if (near) {
        pending.shift();
        result.action = next.action;
        if (next.action === 'shoot') {
          p.charge = next.charge;
          result.aim = aimPoint();
        } else if (next.action === 'pass') {
          result.aim = passPoint();
        }
        return result;
      }
      if (next.wait <= 0) pending.shift();
    }
    return result;
  }

  /**
   * Where a penalty is aimed: the point on the goal line the mouse is over, kept inside
   * the goal mouth so a penalty is never aimed at the stands.
   */
  function penaltyAim() {
    const shootout = state.shootout;
    const turn = shootout ? shootout.turn : state.humanTeam;
    const goalX = targetGoalX(state, turn);
    const half = PITCH.goalWidth / 2;
    if (!input.state.hasAim) return { x: goalX, y: PITCH.height / 2 };
    return {
      x: goalX,
      y: Math.max(PITCH.height / 2 - half, Math.min(PITCH.height / 2 + half, input.state.aim.y)),
    };
  }

  /**
   * Where the human is aiming: the mouse on the pitch, or the goal the player faces.
   */
  function aimPoint() {
    const p = state.controlled;
    if (!p) return { x: PITCH.width, y: PITCH.height / 2 };
    if (input.state.hasAim) return input.state.aim;
    return { x: targetGoalX(state, p.team), y: PITCH.height / 2 };
  }

  /**
   * Where a pass goes: where the mouse points, or the nearest team-mate in the direction
   * the player is facing, so a pass with no mouse is still a pass to somebody.
   */
  function passPoint() {
    const p = state.controlled;
    if (!p) return { x: PITCH.width, y: PITCH.height / 2 };
    if (input.state.hasAim) return input.state.aim;
    const ball = state.ball;
    const right = attacksRight(state, p.team);
    let best = null;
    let bestD = Infinity;
    for (const mate of state.players) {
      if (mate.team !== p.team || mate === p) continue;
      const forward = right ? mate.x - p.x : p.x - mate.x;
      if (forward <= 0.5) continue;
      const d = dist(p.x, p.y, mate.x, mate.y);
      if (d < bestD) {
        bestD = d;
        best = mate;
      }
    }
    if (best) return { x: best.x, y: best.y };
    return { x: targetGoalX(state, p.team), y: PITCH.height / 2 };
  }

  /** Turn the mouse's position on the canvas into a point on the pitch. */
  function onPointerMove(event) {
    const rect = canvas.getBoundingClientRect();
    const { scale, originX, originY } = layoutFor(size.width, size.height);
    // The projection runs backwards: the canvas' x grows right and the pitch's x does too.
    const px = (event.clientX - rect.left - originX) / scale - PITCH.margin;
    const py = (event.clientY - rect.top - originY) / scale - PITCH.margin;
    // The aim stays on the pitch: a shot at the stands is not a shot.
    input.state.aim = {
      x: Math.max(0, Math.min(PITCH.width, px)),
      y: Math.max(0, Math.min(PITCH.height, py)),
    };
    input.state.hasAim = true;
  }
  canvas.addEventListener('pointermove', onPointerMove);

  /** A key that starts the game or ends it. */
  function handleKeys() {
    if (input.tapped(KEYMAP.pause) && screen === SCREEN.PLAY) {
      paused = !paused;
    }
    if (screen === SCREEN.TITLE) {
      if (input.tapped(KEYMAP.shoot) || input.tapped(KEYMAP.pass)) {
        screen = SCREEN.PLAY;
        audio.startCrowd();
        audio.bell();
      }
    } else if (screen === SCREEN.FULL) {
      if (input.tapped(KEYMAP.restart)) {
        state = createMatch(seed);
        previousEvent = null;
        commentary = '';
        screen = SCREEN.PLAY;
        audio.bell();
      }
    }
    if (screen === SCREEN.PLAY) {
      if (input.tapped(KEYMAP.switch)) {
        switchControlled(state);
      }
      // A penalty is struck the moment the key goes down, not when it comes up: the taker
      // has already run up to the ball by then.
      if (state.phase === PHASE.SHOOTOUT) {
        if (input.tapped(KEYMAP.shoot)) {
          pending.push({ action: 'shoot', charge: 0.7, wait: 0 });
        }
      } else {
        // The decisions the human makes. Each press queues one decision; the queue is
        // emptied by the player when they are near enough to the ball.
        if (input.tapped(KEYMAP.shoot)) {
          pending.push({ action: 'shoot', charge: 0, wait: 1.5 });
        }
        if (input.tapped(KEYMAP.pass)) {
          pending.push({ action: 'pass', charge: 0, wait: 1.5 });
        }
        if (input.tapped(KEYMAP.clear)) {
          pending.push({ action: 'clear', charge: 0, wait: 1.5 });
        }
        // The queue never grows without bound: a decision that has waited too long is
        // dropped, so a player who mashes the keys does not fire off a backlog.
        while (pending.length > 3) pending.shift();
      }
    }
  }

  /** The sound and the words for whatever just happened in the match. */
  function reactToEvents() {
    const event = state.lastEvent;
    if (event === previousEvent) return;
    if (event === EVENT.GOAL) {
      audio.cheer(1);
      audio.fanfare();
    } else if (event === EVENT.POST) {
      audio.post();
      audio.cheer(0.45);
    } else if (event === EVENT.SHOT) {
      audio.kick(0.85);
    } else if (event === EVENT.PASS) {
      audio.kick(0.35);
    } else if (event === EVENT.SAVE) {
      audio.save();
      audio.cheer(0.4);
    } else if (event === EVENT.TACKLE) {
      audio.kick(0.2);
    } else if (event === EVENT.WHISTLE) {
      audio.whistle();
    }
    previousEvent = event;
  }

  /** One frame: the keys, the match, the words and the drawing. */
  function frame(now) {
    if (!running) return;
    const seconds = now / 1000;
    let dt = lastTime === 0 ? 0 : seconds - lastTime;
    lastTime = seconds;
    if (dt > 0.25) dt = 0.25;

    handleKeys();

    // The shoot key's charge: hold it and the shot goes further. The charge is read when
    // the key goes up, because that is how long it was held for.
    if (input.state.down.has('Space')) {
      shootHold = Math.min(shootHold + dt, KICK.chargeTime);
      charge = shootHold / KICK.chargeTime;
    } else {
      if (shootHold > 0) {
        for (let i = pending.length - 1; i >= 0; i -= 1) {
          if (pending[i].action === 'shoot') {
            pending[i].charge = charge;
            break;
          }
        }
      }
      shootHold = 0;
      charge = 0;
    }

    if (screen === SCREEN.PLAY && !paused) {
      accumulator += dt;
      let steps = 0;
      while (accumulator >= FIXED_STEP && steps < 40) {
        stepMatch(state, FIXED_STEP, humanInput());
        accumulator -= FIXED_STEP;
        steps += 1;
      }
      reactToEvents();
      const line = commentate(state, random, previousEvent);
      if (line) {
        commentary = line;
        commentaryTimer = 3.4;
      }
      // The crowd's murmur rises as the ball gets near a goal and settles again when it
      // goes away: the ground gets nervous before a chance.
      audio.setCrowd(crowdNerve(state));
      if (state.phase === PHASE.FULL_TIME && state.banner && state.banner.timer > 998) {
        screen = SCREEN.FULL;
        audio.whistle();
        audio.fanfare();
      }
      if (state.phase === PHASE.HALF_TIME && screen === SCREEN.PLAY) {
        // The half-time card is drawn over the pitch for a moment.
        commentaryTimer = 0;
      }
    }

    commentaryTimer = Math.max(0, commentaryTimer - dt);

    draw(size, seconds);
    input.endFrame();
    requestAnimationFrame(frame);
  }

  /** Draw everything for one frame. */
  function draw(size, time) {
    const opts = { aim: null, charge: 0 };
    if (screen === SCREEN.PLAY && state.controlled) {
      // The arrow follows the mouse when the mouse is on the pitch, and otherwise points
      // at the goal the player is attacking.
      const so = state.shootout;
      // In a shootout the arrow comes from the taker and points at the goal they are
      // taking the penalty at.
      opts.aim = so && so.taker ? penaltyAim() : aimPoint();
      opts.charge = charge;
    }
    drawGame(ctx, state, size.width, size.height, time, opts);
    drawSidePanel(ctx, state, size.width, size.height, screen === SCREEN.PLAY);

    // The commentary, in a box above the bottom of the screen.
    if (commentaryTimer > 0 && screen === SCREEN.PLAY) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, commentaryTimer);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '500 17px "Arial Narrow", Arial, sans-serif';
      const w = Math.min(size.width - 80, 720);
      const x = (size.width - w) / 2;
      const y = size.height - 42;
      ctx.fillStyle = 'rgba(4,10,18,0.80)';
      ctx.fillRect(x, y - 17, w, 34);
      ctx.fillStyle = '#dbe9f6';
      ctx.fillText(commentary, size.width / 2, y);
      ctx.restore();
    }

    if (screen === SCREEN.TITLE) {
      drawTitle(ctx, state, size.width, size.height, time);
    } else if (screen === SCREEN.FULL) {
      drawFullTime(ctx, state, size.width, size.height, scorerLines(state), time);
    } else if (paused) {
      ctx.save();
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = '#040a12';
      ctx.fillRect(0, 0, size.width, size.height);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f2f7fc';
      ctx.font = '800 56px "Arial Narrow", Arial, sans-serif';
      ctx.fillText('PAUSED', size.width / 2, size.height / 2);
      ctx.fillStyle = '#9fc3dd';
      ctx.font = '500 18px "Arial Narrow", Arial, sans-serif';
      ctx.fillText('Press P to carry on', size.width / 2, size.height / 2 + 42);
      ctx.restore();
    }
  }

  // The first frame.
  requestAnimationFrame(frame);

  return {    /** Stop the game and let go of the listeners. */
    destroy() {
      running = false;
      globalThis.removeEventListener('resize', onResize);
      canvas.removeEventListener('pointermove', onPointerMove);
      input.destroy();
    },
    /** The state of the match, for the screenshot scenes and the tests. */
    get state() {
      return state;
    },
    /** How hard the shot is at this moment, from 0 to 1. */
    get charge() {
      return charge;
    },
    /** Where the human is aiming, on the pitch. */
    aimPoint,
    /** The decisions the human has queued but not yet made, for the tests. */
    get pending() {
      return pending.slice();
    },
  };
}
