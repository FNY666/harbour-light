// The penalty shootout: the tie-break when the match ends level.
//
// A kick has three moments: the taker runs up to the ball, the ball is struck, and the
// keeper dives. The ball counts when it crosses the goal line between the posts and under
// the bar. Each side takes five kicks, then one more each until the tie is broken.

import { BALL, KICK, MATCH, PITCH, SHOOTOUT, attacksRight, targetGoalX } from './config.js';
import { clamp, dist } from './geometry.js';
import { kickBall, resetBall } from './ball.js';

export const SHOOT_PHASE = {
  READY: 'ready',
  RUNNING: 'running',
  STRUCK: 'struck',
  DONE: 'done',
};

/**
 * The shootout: the state of it, and the two players who take part in each kick.
 */
export function createShootout(state) {
  const shootout = {
    phase: SHOOT_PHASE.READY,
    // Which side is taking the kick, and how many kicks each side has taken.
    turn: state.humanTeam,
    home: 0,
    away: 0,
    // The kicks, in the order they were taken: 'goal' or 'miss'.
    kicks: { home: [], away: [] },
    // The round number: the fifth kick of each side is the fifth kick of the round.
    round: 1,
    // The timer for the current phase.
    timer: 0,
    // How long the taker has been standing over the ball on this kick.
    waited: 0,
    // Who has taken the kick and who has saved it. The two change with every turn: the
    // side taking the kick sends its own striker up and its opponent's keeper to the line.
    taker: null,
    keeper: null,
    // The taker's aim, on the goal line.
    aim: { x: 0, y: 0 },
    // Where the ball is going, and whether it has been counted.
    result: null,
    // The keeper's dive: which way the keeper goes.
    dive: 0,
    // The last message, for the banner.
    message: '',
  };
  prepare(shootout, state);
  return shootout;
}

/** The side's own striker, the one who takes its penalties. */
function strikerOf(state, team) {
  return state.players.find((p) => p.team === team && p.role === 'forward')
    ?? state.players.find((p) => p.team === team && p.role !== 'keeper');
}

/** The keeper of the side that is not taking the kick. */
function keeperOf(state, team) {
  return state.players.find((p) => p.team !== team && p.role === 'keeper');
}

/** Put the taker and the keeper in their places, and the ball on the spot. */
function prepare(shootout, state) {
  const turn = shootout.turn;
  // The side taking the kick attacks the goal it is aiming at.
  const right = attacksRight(state, turn);
  const goalX = right ? PITCH.width : 0;
  const spotX = right ? PITCH.width - SHOOTOUT.spot : SHOOTOUT.spot;

  const taker = strikerOf(state, turn);
  const keeper = keeperOf(state, turn);
  shootout.taker = taker;
  shootout.keeper = keeper;
  if (taker) {
    taker.x = spotX;
    taker.y = PITCH.height / 2;
    taker.vx = 0;
    taker.vy = 0;
    taker.action = 'hold';
    taker.aim = { x: goalX, y: PITCH.height / 2 };
    taker.charge = 0;
  }
  if (keeper) {
    keeper.x = right ? PITCH.width - 0.6 : 0.6;
    keeper.y = PITCH.height / 2;
    keeper.vx = 0;
    keeper.vy = 0;
    keeper.action = 'hold';
  }
  resetBall(state.ball, spotX, PITCH.height / 2);
  state.ball.lastTouch = null;
  state.ball.lastTouchTeam = null;

  // The taker's aim is the middle of the goal, until the human points somewhere else.
  shootout.aim = { x: goalX, y: PITCH.height / 2 };
  shootout.dive = 0;
  shootout.result = null;
  shootout.phase = SHOOT_PHASE.READY;
  shootout.timer = SHOOTOUT.takeTime;
  shootout.waited = 0;
}

/** The keeper's dive: it goes towards the side the ball is not on, most of the time. */
function keeperDive(state, shootout) {
  const keeper = shootout.keeper;
  if (!keeper) return;
  const goalX = targetGoalX(state, shootout.turn);
  const side = state.random() < 0.5 ? -1 : 1;
  // The keeper goes to one of three places: a corner, or the middle.
  const spot = state.random() < 0.34 ? 0 : side * (1.6 + state.random() * 1.9);
  keeper.diveY = PITCH.height / 2 + spot;
  keeper.diveX = goalX + (goalX === 0 ? 0.9 : -0.9);
  keeper.diving = true;
}

/**
 * One step of the shootout. It returns true when the shootout is over.
 *
 * `humanInput` is the human's decision for this kick, or null when the computer takes it.
 */
export function stepShootout(state, shootout, dt, humanInput) {
  const taker = shootout.taker;
  const keeper = shootout.keeper;
  const turn = shootout.turn;
  const goalX = targetGoalX(state, turn);
  const right = attacksRight(state, turn);
  const spotX = right ? PITCH.width - SHOOTOUT.spot : SHOOTOUT.spot;

  if (shootout.phase === SHOOT_PHASE.READY) {
    shootout.timer -= dt;
    // How long the taker has been standing over the ball.
    shootout.waited += dt;
    // The taker runs up to the ball. The human's own run-up is the same run-up.
    if (taker) {
      const dx = spotX - taker.x;
      const dy = PITCH.height / 2 - taker.y;
      const d = Math.hypot(dx, dy) || 1;
      const run = Math.min(1, d / 2.2);
      taker.x += (dx / d) * run * 9 * dt;
      taker.y += (dy / d) * run * 9 * dt;
      taker.facing = right ? 0 : 180;
    }
    // The human's aim is where the mouse points, and the human's key starts the kick.
    if (humanInput && humanInput.aim) shootout.aim = humanInput.aim;
    if (humanInput && humanInput.action === 'shoot') {
      strike(state, shootout, humanInput.aim ?? shootout.aim, humanInput.charge ?? 0.7);
      return false;
    }
    // The computer's kick: it aims for a corner and picks a power.
    if (!humanInput && shootout.waited >= SHOOTOUT.computerTake) {
      const side = state.random() < 0.5 ? -1 : 1;
      const aim = {
        x: goalX,
        y: PITCH.height / 2 + side * (1.2 + state.random() * 1.7),
      };
      strike(state, shootout, aim, 0.55 + state.random() * 0.35);
    }
    // The human who never takes the kick does not hold the shootout up: when the time for
    // the kick has run out, the kick is taken without them.
    if (humanInput && shootout.waited >= SHOOTOUT.takeTime) {
      strike(state, shootout, shootout.aim, 0.7);
    }
    return false;
  }

  if (shootout.phase === SHOOT_PHASE.RUNNING) {
    // The ball has been struck and the keeper is diving.
    shootout.timer -= dt;
    // The keeper moves towards where it is diving.
    if (keeper && keeper.diving) {
      const dy = (keeper.diveY ?? keeper.y) - keeper.y;
      keeper.y += Math.sign(dy) * Math.min(Math.abs(dy), 11 * dt);
      // The keeper's hands: a ball that goes past them is saved.
      if (saved(state, shootout)) {
        finish(state, shootout, false, 'SAVED');
        return false;
      }
    }
    // The ball is counted when it crosses the line between the posts and under the bar.
    const crossed = right ? state.ball.x >= PITCH.width - 0.2 : state.ball.x <= 0.2;
    if (crossed) {
      const inside = Math.abs(state.ball.y - PITCH.height / 2) <= SHOOTOUT.aimWidth / 2;
      const under = state.ball.z <= 2.44;
      finish(state, shootout, inside && under, inside && under ? null : 'MISSED');
      return false;
    }
    // The ball has gone past everyone, or it is out of play.
    const wide = state.ball.y < 0 || state.ball.y > PITCH.height || state.ball.x < 0 || state.ball.x > PITCH.width;
    if (shootout.timer <= 0 || wide) {
      finish(state, shootout, false, wide ? 'MISSED' : 'SAVED');
    }
    return false;
  }

  if (shootout.phase === SHOOT_PHASE.DONE) {
    shootout.timer -= dt;
    if (shootout.timer <= 0) {
      if (advance(shootout, state)) return true;
      prepare(shootout, state);
    }
    return false;
  }
  return false;
}

/**
 * The keeper's hands: a ball that reaches the keeper's reach while the keeper is diving
 * towards it is pushed away, and the kick is a miss.
 */
function saved(state, shootout) {
  const keeper = shootout.keeper;
  if (!keeper) return false;
  const ball = state.ball;
  // The keeper's reach: the ball is saved when it comes within a body of the keeper's
  // hands, at a height the keeper can get to.
  const d = dist(ball.x, ball.y, keeper.x, keeper.y);
  if (d > SHOOTOUT.reach) return false;
  if (ball.z > SHOOTOUT.reachHigh) return false;
  // The keeper has to be going the right way: a keeper who has dived the other way does
  // not save it, even if the ball goes past them.
  const divingY = keeper.diveY ?? keeper.y;
  const toward = Math.sign(divingY - keeper.y);
  const ballSide = Math.sign(ball.y - keeper.y);
  if (toward !== 0 && ballSide !== 0 && toward !== ballSide) return false;
  // The ball is pushed away from the goal.
  const away = attacksRight(state, shootout.turn) ? -1 : 1;
  ball.vx = away * 9;
  ball.vy = (ball.y - keeper.y) * 2.4;
  ball.vz = 3.2;
  return true;
}

/** The ball is struck. */
function strike(state, shootout, aim, charge) {
  const taker = shootout.taker;
  const ball = state.ball;
  const dx = aim.x - ball.x;
  const dy = aim.y - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const power = clamp(charge, 0, 1);
  const speed = KICK.shotSpeedMin + (KICK.shotSpeedMax - KICK.shotSpeedMin) * (0.45 + 0.55 * power);
  kickBall(ball, dx / d, dy / d, speed, KICK.shotLiftMin, taker);
  shootout.phase = SHOOT_PHASE.RUNNING;
  shootout.timer = SHOOTOUT.reachTime;
  keeperDive(state, shootout);
  if (taker) taker.action = 'shoot';
}

/** The kick is counted: a goal or a miss. */
function finish(state, shootout, scored, why) {
  shootout.phase = SHOOT_PHASE.DONE;
  shootout.timer = scored ? SHOOTOUT.celebration : 1.5;
  shootout.result = scored ? 'goal' : 'miss';
  shootout.kicks[shootout.turn].push(shootout.result);
  if (scored) {
    shootout[shootout.turn] += 1;
    // The shootout's goals are the shootout's own: the score on the scoreboard is the
    // score of the match, and a penalty does not change it.
    state.lastEvent = 'goal';
    state.lastEventTeam = shootout.turn;
    shootout.message = 'SCORED';
  } else {
    state.lastEvent = 'post';
    state.lastEventTeam = null;
    shootout.message = why ?? 'MISSED';
  }
  // The banner says what the kick was, and who took it.
  const club = MATCH[shootout.turn];
  state.banner = {
    text: shootout.message,
    sub: shootout.message === 'SCORED'
      ? `${club.name} score it`
      : `${club.name} ${shootout.message.toLowerCase()}`,
    timer: scored ? SHOOTOUT.celebration : 1.6,
    big: scored,
  };
  if (shootout.keeper) shootout.keeper.diving = false;
}

/**
 * The next kick: the other side takes it. The shootout is over when one side cannot catch
 * up, and after five kicks each it goes to sudden death: one kick each, and the first side
 * to score while the other has taken the same number of kicks wins.
 */
function advance(shootout, state) {
  const homeKicks = shootout.kicks.home.length;
  const awayKicks = shootout.kicks.away.length;
  const h = shootout.home;
  const a = shootout.away;
  const full = SHOOTOUT.kicks;

  if (homeKicks < full || awayKicks < full) {
    // A side that has taken all five cannot catch up if the other side is already past
    // the most it could still reach.
    if (homeKicks >= full && a > h + (full - awayKicks)) return true;
    if (awayKicks >= full && h > a + (full - homeKicks)) return true;
    nextTurn(shootout);
    return false;
  }

  // Sudden death. The kicks are taken one each, so the shootout can only be decided when
  // both sides have taken the same number of kicks.
  if (homeKicks === awayKicks) {
    if (h !== a) return true;
    nextTurn(shootout);
    return false;
  }
  // One side has taken one more kick than the other: the other side has to take its kick
  // before anything can be decided.
  shootout.turn = homeKicks > awayKicks ? 'away' : 'home';
  shootout.round = Math.max(homeKicks, awayKicks) + 1;
  return false;
}

/** The other side takes the next kick. */
function nextTurn(shootout) {
  shootout.turn = shootout.turn === 'home' ? 'away' : 'home';
  shootout.round = Math.max(shootout.kicks.home.length, shootout.kicks.away.length) + 1;
}

/** The shootout's own score, for the card at the end. */
export function shootoutScore(shootout) {
  return { home: shootout.home, away: shootout.away };
}
