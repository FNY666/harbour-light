// The match: the state of the game, and the rules that move it on. A match is a clock that
// runs down, a score, and the ball being played between ten players until somebody scores.

import { BALL, FORMATION, KICK, MATCH, PITCH, PLAYER, SQUAD } from './config.js';
import { clamp, dist, pointSegment } from './geometry.js';
import { createBall, kickBall, resetBall, stepBall } from './ball.js';
import { createRandom } from './random.js';
import { createPlayer, nearestToBall, resetPlayers, stepPlayer } from './players.js';
import { thinkTeam, wobble } from './ai.js';

export const PHASE = {
  KICKOFF: 'kickoff',
  RESTART: 'restart',
  PLAY: 'play',
  GOAL: 'goal',
  HALF_TIME: 'half-time',
  FULL_TIME: 'full-time',
};

export const EVENT = {
  GOAL: 'goal',
  SAVE: 'save',
  SHOT: 'shot',
  PASS: 'pass',
  TACKLE: 'tackle',
  WHISTLE: 'whistle',
  POST: 'post',
};

export function createMatch(seed = 1) {
  const players = [];
  for (const team of ['home', 'away']) {
    const squad = SQUAD[team];
    FORMATION[team].forEach((role, index) => {
      players.push(createPlayer(team, index, squad[index], role));
    });
  }

  const state = {
    phase: PHASE.KICKOFF,
    clock: MATCH.durationSec,
    elapsed: 0,
    phaseTimer: MATCH.kickoffDelay,
    half: 1,
    score: { home: 0, away: 0 },
    shots: { home: 0, away: 0 },
    passes: { home: 0, away: 0 },
    tackles: { home: 0, away: 0 },
    possessionTime: { home: 0, away: 0 },
    ball: createBall(PITCH.width / 2, PITCH.height / 2),
    players,
    // Which side the human plays and which team they are on.
    humanTeam: 'home',
    controlled: null,
    // The pressure on the ball's owner: how many opponents are close.
    pressure: 0,
    // The last event, for the commentary and the crowd.
    lastEvent: null,
    lastEventTeam: null,
    // The banner across the middle of the screen.
    banner: null,
    // The goalscorers, for the end-of-match card.
    scorers: [],
    // The seed the match was started with, and the random source it draws from.
    seed,
    random: createRandom(seed * 7919 + 13),
  };
  state.controlled = state.players.find((p) => p.team === state.humanTeam && p.role !== 'keeper');
  setupKickoff(state, 'home');
  return state;
}

/** Put the ball on the centre spot and set both sides up to start. */
export function setupKickoff(state, kickingTeam) {
  resetBall(state.ball, PITCH.width / 2, PITCH.height / 2);
  state.phase = PHASE.KICKOFF;
  state.phaseTimer = MATCH.kickoffDelay;
  state.lastEvent = EVENT.WHISTLE;
  state.lastEventTeam = null;
  state.banner = { text: kickingTeam === state.humanTeam ? 'KICK OFF' : 'KICK OFF', sub: `${clubOf(state, kickingTeam).name} get going`, timer: MATCH.kickoffDelay };
  state.kickingTeam = kickingTeam;
  // The kicking side stands over the ball; the other side gives it room.
  resetPlayers(state.players);
  for (const p of state.players) {
    if (p.team === kickingTeam && p.role === 'forward') {
      p.x = PITCH.width / 2 - 1.4;
      p.y = PITCH.height / 2;
    } else if (p.team === kickingTeam) {
      p.x = PITCH.width / 2 - 4.5;
      p.y = p.role === 'keeper' ? p.homeX : PITCH.height / 2 + (p.homeY - PITCH.height / 2) * 0.9;
    } else {
      p.x = PITCH.width / 2 + 4.5;
      p.y = p.role === 'keeper' ? p.homeX : PITCH.height / 2 + (p.homeY - PITCH.height / 2) * 0.9;
    }
  }
}

/** The club a side plays for. */
export function clubOf(state, team) {
  return team === 'home' ? MATCH.home : MATCH.away;
}

/** The taker puts the ball back in play. */
function takeRestart(state) {
  const restart = state.restart;
  state.restart = null;
  if (!restart) return;
  const ball = state.ball;
  const taker = state.players
    .filter((p) => p.team === restart.team && p.role !== 'keeper')
    .sort((a, b) => Math.hypot(a.x - restart.x, a.y - restart.y) - Math.hypot(b.x - restart.x, b.y - restart.y))[0];
  if (!taker) return;
  // The ball is played along the ground towards the middle of the pitch.
  const dx = PITCH.width / 2 - restart.x;
  const dy = PITCH.height / 2 - restart.y;
  const d = Math.hypot(dx, dy) || 1;
  kickBall(ball, dx / d, dy / d, clamp(d * 1.2, KICK.passSpeedMin, KICK.passSpeedMax), 0, taker);
}

/**
 * One step of the match: the clock, the phase, the players, the ball and the rules.
 */
export function stepMatch(state, dt, humanInput) {
  const ball = state.ball;

  if (state.phase === PHASE.FULL_TIME || state.phase === PHASE.HALF_TIME) {
    if (state.phase === PHASE.HALF_TIME) {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        state.half = 2;
        state.phase = PHASE.KICKOFF;
        state.phaseTimer = MATCH.kickoffDelay;
        state.banner = { text: 'SECOND HALF', sub: 'The sides change ends', timer: MATCH.kickoffDelay };
        state.kickingTeam = 'away';
        state.banner = { text: 'SECOND HALF', sub: `${clubOf(state, 'away').name} get the second half under way`, timer: MATCH.kickoffDelay };
      }
    }
    return;
  }

  state.phaseTimer -= dt;
  if (state.banner) {
    state.banner.timer -= dt;
    if (state.banner.timer <= 0) state.banner = null;
  }

  if (state.phase === PHASE.KICKOFF) {
    if (state.phaseTimer <= 0) {
      state.phase = PHASE.PLAY;
      // The kicking side taps the ball.
      const kicker = state.players.find((p) => p.team === state.kickingTeam && p.role === 'forward');
      if (kicker) {
        const dir = state.kickingTeam === 'home' ? 1 : -1;
        kickBall(ball, dir, 0, KICK.passSpeedMin + 2, 0, kicker);
      }
      state.banner = null;
    }
  } else if (state.phase === PHASE.RESTART) {
    // The ball is put back where it went out and the other side takes it.
    if (state.phaseTimer <= 0) {
      state.phase = PHASE.PLAY;
      takeRestart(state);
    }
    // The players walk to their places while the ball is set down.
    stepPlayersOnly(state, dt, humanInput);
    stepBall(ball, dt);
    return;
  } else if (state.phase === PHASE.GOAL) {
    if (state.phaseTimer <= 0) {
      const kicking = state.lastEventTeam === 'home' ? 'away' : 'home';
      setupKickoff(state, kicking);
    }
    // The ball still rolls while the crowd celebrates.
    stepBall(ball, dt);
    stepPlayersOnly(state, dt, humanInput);
    return;
  }

  if (state.phase === PHASE.PLAY) {
    state.clock = Math.max(0, state.clock - dt);
    state.elapsed += dt;
    if (state.clock <= 0) {
      endMatch(state);
      return;
    }
    if (state.half === 1 && state.elapsed >= MATCH.durationSec / 2 && state.clock > 0) {
      state.phase = PHASE.HALF_TIME;
      state.phaseTimer = 3.2;
      state.banner = { text: 'HALF TIME', sub: `${state.score.home} - ${state.score.away}`, timer: 3.2 };
      state.lastEvent = EVENT.WHISTLE;
      return;
    }
  }

  // The players act.
  stepPlayersOnly(state, dt, humanInput);

  // The ball moves.
  stepBall(ball, dt);

  // And the rules apply to it.
  resolveBallBounds(state, dt);
  resolveBallContacts(state, dt);
}

/** The players' own step, without the ball's. */
function stepPlayersOnly(state, dt, humanInput) {
  const ball = state.ball;
  const aiInputs = thinkTeam(state, 'home', dt);
  const aiAway = thinkTeam(state, 'away', dt);

  for (const p of state.players) {
    let input;
    if (p === state.controlled && humanInput) {
      input = humanInput;
      p.action = humanInput.action ?? 'move';
      if (humanInput.aim) p.aim = humanInput.aim;
    } else {
      input = p.team === 'home' ? aiInputs.get(p) : aiAway.get(p);
      if (!input) input = { x: 0, y: 0, sprint: false };
      if (input.action) p.action = input.action;
    }
    stepPlayer(p, dt, input);
  }

  // The pressure on the ball's owner: how many opponents are pressing.
  const owner = ball.lastTouch;
  let pressure = 0;
  if (owner) {
    for (const opp of state.players) {
      if (opp.team === owner.team) continue;
      const d = dist(opp.x, opp.y, owner.x, owner.y);
      if (d < 6) pressure += (6 - d) / 6;
    }
    pressure = clamp(pressure, 0, 1.4);
  }
  state.pressure = pressure;
}

/** The ball's collision with the ground: the touchlines, the goal lines and the goal frames. */
function resolveBallBounds(state, dt) {
  const ball = state.ball;
  const w = PITCH.width;
  const h = PITCH.height;
  const r = BALL.radius;

  // The touchlines: the ball is played off the boards along the side of the ground, the way
  // a five-a-side game is played on a caged pitch.
  if (ball.y - r < 0) {
    ball.y = r;
    ball.vy = Math.abs(ball.vy) * BALL.restitution;
  } else if (ball.y + r > h) {
    ball.y = h - r;
    ball.vy = -Math.abs(ball.vy) * BALL.restitution;
  }

  // The goal lines: a goal, a post, or the ball out of play.
  const halfMouth = PITCH.goalWidth / 2;
  const inMouth = Math.abs(ball.y - h / 2) < halfMouth - r * 0.4;
  const lowEnough = ball.z < PITCH.goalHeight - r;

  for (const side of ['home', 'away']) {
    const goalX = side === 'home' ? 0 : w;
    const dir = side === 'home' ? 1 : -1;
    const crossed = side === 'home' ? ball.x - r < goalX : ball.x + r > goalX;
    if (!crossed) continue;

    if (inMouth && lowEnough) {
      // The ball is in the goal: it settles in the net.
      const netX = goalX + dir * PITCH.goalDepth * 0.55;
      ball.x = netX;
      ball.vx *= 0.2;
      ball.vy *= 0.35;
      ball.vz = 0;
      ball.z = 0;
      scoreGoal(state, side);
      return;
    }

    if (inMouth && !lowEnough) {
      // Over the bar.
      ball.x = goalX + dir * r;
      ball.vx = dir * Math.abs(ball.vx) * BALL.restitution;
      state.lastEvent = EVENT.POST;
      state.banner = { text: 'OVER THE BAR', sub: 'Just wide and high', timer: 1.6 };
      continue;
    }

    // The frame of the goal: the post.
    const postHit = Math.abs(Math.abs(ball.y - h / 2) - halfMouth) < r + PITCH.lineWidth;
    if (postHit && ball.z < PITCH.goalHeight) {
      ball.x = goalX + dir * r;
      ball.vx = dir * Math.abs(ball.vx) * BALL.restitution;
      state.lastEvent = EVENT.POST;
      state.banner = { text: 'OFF THE POST', sub: 'The frame rings', timer: 1.6 };
      continue;
    }

    // Out of play: a throw-in or a corner.
    ball.x = goalX + dir * r;
    ball.vx = 0;
    ball.vy *= 0.4;
    outOfPlay(state, side, 'goal-line');
  }
}

/** The ball's collision with the players: a touch, a tackle, a keeper's hands. */
function resolveBallContacts(state, dt) {
  const ball = state.ball;

  for (const p of state.players) {
    const reach = p.role === 'keeper' ? PLAYER.keeperReach : PLAYER.controlRadius;
    const d = dist(p.x, p.y, ball.x, ball.y);
    const touching = ball.z <= PLAYER.radius + 0.35;

    if (touching && d < reach + BALL.radius && p.touchTimer <= 0) {
      handleTouch(state, p);
      continue;
    }

    // A body in the way of the ball, at speed, pushes it.
    if (touching && d < PLAYER.radius + BALL.radius) {
      const push = 26;
      const dx = (ball.x - p.x) / (d || 1);
      const dy = (ball.y - p.y) / (d || 1);
      ball.vx = ball.vx * 0.35 + dx * push;
      ball.vy = ball.vy * 0.35 + dy * push;
      ball.lastTouch = p;
      ball.lastTouchTeam = p.team;
    }
  }
}

/** A player touches the ball: they take it, pass it, shoot it or clear it. */
function handleTouch(state, p) {
  const ball = state.ball;
  const action = p.action;
  const attackingRight = p.team === 'home';
  const goalX = attackingRight ? PITCH.width : 0;

  if (action === 'shoot') {
    const aim = p.aim ?? { x: goalX, y: PITCH.height / 2 };
    const dx = aim.x - ball.x;
    const dy = aim.y - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    const power = clamp(p.charge ?? 0.5, 0, 1);
    const speed = KICK.shotSpeedMin + (KICK.shotSpeedMax - KICK.shotSpeedMin) * (0.45 + 0.55 * power);
    const lift = KICK.shotLiftMin + (KICK.shotLiftMax - KICK.shotLiftMin) * power;
    kickBall(ball, dx / d, dy / d, speed, lift, p);
    p.touchTimer = PLAYER.touchCooldown;
    p.intent = 0;
    state.shots[p.team] += 1;
    state.lastEvent = EVENT.SHOT;
    state.lastEventTeam = p.team;
    state.banner = { text: 'SHOT!', sub: `${p.name} lets fly`, timer: 1.1 };
    return;
  }

  if (action === 'pass') {
    const aim = p.aim ?? { x: ball.x + (attackingRight ? 10 : -10), y: ball.y };
    const dx = aim.x - ball.x;
    const dy = aim.y - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    const speed = clamp(d * 1.35, KICK.passSpeedMin, KICK.passSpeedMax);
    const lift = d > 13 ? KICK.passLiftFar : 0;
    kickBall(ball, dx / d, dy / d, speed, lift, p);
    p.touchTimer = PLAYER.touchCooldown;
    p.intent = 0;
    state.passes[p.team] += 1;
    state.lastEvent = EVENT.PASS;
    state.lastEventTeam = p.team;
    return;
  }

  if (action === 'clear') {
    const dir = attackingRight ? 1 : -1;
    const dx = dir + (p.y - PITCH.height / 2) * 0.02;
    const dy = (PITCH.height / 2 - p.y) * 0.08;
    const d = Math.hypot(dx, dy) || 1;
    kickBall(ball, dx / d, dy / d, KICK.clearSpeed, 5.5, p);
    p.touchTimer = PLAYER.touchCooldown;
    state.lastEvent = EVENT.PASS;
    state.lastEventTeam = p.team;
    return;
  }

  // Otherwise the player takes the ball along with them: it sits at their feet.
  const speed = Math.max(p.speed, 4);
  const dx = p.vx !== 0 || p.vy !== 0 ? p.vx : (attackingRight ? 1 : -1);
  const dy = p.vy !== 0 ? p.vy : 0;
  const d = Math.hypot(dx, dy) || 1;
  ball.vx = (dx / d) * speed * 1.08;
  ball.vy = (dy / d) * speed * 1.08;
  ball.vz = 0;
  ball.z = 0.02;
  ball.lastTouch = p;
  ball.lastTouchTeam = p.team;
  p.touchTimer = PLAYER.touchCooldown;
}

/** A goal: the score, the clock, the crowd and the restart. */
function scoreGoal(state, scoringTeam) {
  if (state.phase !== PHASE.PLAY) return;
  state.score[scoringTeam] += 1;
  state.phase = PHASE.GOAL;
  state.phaseTimer = MATCH.goalCelebration;
  state.lastEvent = EVENT.GOAL;
  state.lastEventTeam = scoringTeam;

  const scorer = state.ball.lastTouch;
  const ownGoal = scorer && scorer.team !== scoringTeam;
  const who = scorer ? scorer.name : 'the striker';
  state.scorers.push({
    team: scoringTeam,
    name: who,
    own: Boolean(ownGoal),
    minute: Math.ceil((MATCH.durationSec - state.clock) / 60),
  });

  const club = clubOf(state, scoringTeam);
  state.banner = {
    text: ownGoal ? 'OWN GOAL' : 'GOAL!',
    sub: ownGoal ? `${who} put it past his own keeper` : `${who} scores for ${club.name}`,
    timer: MATCH.goalCelebration,
    big: true,
  };
}

/**
 * The ball goes out of play: the restart, and who takes it.
 *
 * The ball was put out by one side, so the other side takes the restart. A ball that leaves
 * over the goal line is a corner if it was the attacking side's own doing, and a goal kick
 * for the defending side otherwise.
 */
function outOfPlay(state, side, kind) {
  const ball = state.ball;
  const lastTeam = ball.lastTouchTeam ?? 'home';
  const otherTeam = lastTeam === 'home' ? 'away' : 'home';

  // Which goal line it left by: the one at `side`.
  const goalX = side === 'home' ? 0 : PITCH.width;
  const dir = side === 'home' ? 1 : -1;

  // The side that took the last touch was attacking this goal if they were moving towards it.
  const attackingThatGoal = lastTeam === 'home' ? side === 'away' : side === 'home';

  let restartX;
  let restartY;
  let label;
  let takingTeam;

  if (kind === 'touchline') {
    // A throw-in: the ball is put back on the line it crossed.
    restartX = clamp(ball.x, 1, PITCH.width - 1);
    restartY = ball.y < PITCH.height / 2 ? 0.4 : PITCH.height - 0.4;
    label = 'THROW IN';
    takingTeam = otherTeam;
  } else if (attackingThatGoal) {
    // A corner: the attacking side takes it from the flag.
    restartX = goalX + dir * 0.5;
    restartY = ball.y < PITCH.height / 2 ? 0.5 : PITCH.height - 0.5;
    label = 'CORNER';
    takingTeam = lastTeam;
  } else {
    // A goal kick: the defending side takes it from the edge of their six-yard box.
    restartX = goalX + dir * PITCH.sixDepth;
    restartY = PITCH.height / 2;
    label = 'GOAL KICK';
    takingTeam = otherTeam;
  }

  state.phase = PHASE.RESTART;
  state.phaseTimer = 1.0;
  state.lastEvent = EVENT.WHISTLE;
  state.banner = {
    text: label,
    sub: `${clubOf(state, takingTeam).name} take it`,
    timer: 1.0,
  };

  // The ball is put back where it went out, and the side takes it.
  resetBall(ball, restartX, restartY);
  state.kickingTeam = takingTeam;
  state.restart = { x: restartX, y: restartY, team: takingTeam };

  // The taker walks up to the ball, and the other side gives it room.
  const taker = state.players
    .filter((p) => p.team === takingTeam && p.role !== 'keeper')
    .sort((a, b) => Math.hypot(a.x - restartX, a.y - restartY) - Math.hypot(b.x - restartX, b.y - restartY))[0];
  if (taker) {
    taker.x = restartX - dir * 1.2;
    taker.y = restartY;
    taker.action = 'pass';
    taker.aim = { x: PITCH.width / 2, y: PITCH.height / 2 };
  }
}

/** The match is over. */
export function endMatch(state) {
  state.phase = PHASE.FULL_TIME;
  state.clock = 0;
  const home = clubOf(state, 'home');
  const away = clubOf(state, 'away');
  const verdict = state.score.home > state.score.away
    ? `${home.name} win it`
    : state.score.home < state.score.away
      ? `${away.name} win it`
      : 'The match is drawn';
  state.banner = {
    text: 'FULL TIME',
    sub: `${home.short} ${state.score.home} - ${state.score.away} ${away.short} — ${verdict}`,
    timer: 999,
    big: true,
  };
}

/** The human's team: its club, its score and its players. */
export function humanTeam(state) {
  return state.humanTeam;
}

/** The player the human controls: the nearest outfield player to the ball. */
export function pickControlled(state) {
  const outfield = state.players.filter((p) => p.team === state.humanTeam && p.role !== 'keeper');
  let best = outfield[0];
  let bestDist = Infinity;
  for (const p of outfield) {
    const d = dist(p.x, p.y, state.ball.x, state.ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

/** Switch to the player nearest the ball, when the human asks for it. */
export function switchControlled(state) {
  state.controlled = pickControlled(state);
  return state.controlled;
}
