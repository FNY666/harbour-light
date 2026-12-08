// The match: the state of the game, and the rules that move it on. A match is a clock that
// runs down, a score, and the ball being played between ten players until somebody scores.

import { BALL, FORMATION, KICK, MATCH, PITCH, PLAYER, SQUAD, attacksRight, targetGoalX, teamAttackingGoal } from './config.js';
import { clamp, dist, pointSegment } from './geometry.js';
import { ballSpeed, createBall, kickBall, resetBall, stepBall } from './ball.js';
import { createRandom } from './random.js';
import { createPlayer, nearestToBall, resetPlayers, stepPlayer } from './players.js';
import { thinkTeam, wobble } from './ai.js';
import { createShootout, stepShootout, SHOOT_PHASE } from './shootout.js';

export const PHASE = {
  KICKOFF: 'kickoff',
  RESTART: 'restart',
  PLAY: 'play',
  GOAL: 'goal',
  HALF_TIME: 'half-time',
  SHOOTOUT: 'shootout',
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
    // What the side with the ball is thinking about. The thought belongs to the ball
    // rather than to a player, so that it is not lost when the ball changes hands.
    thought: { shot: 0, pass: 0, clear: 0, side: null },
    // How long before another challenge can be made.
    challengeTimer: 0,
    // The shootout, when the match is drawn.
    shootout: null,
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
  // The side that is attacking to the right kicks off from the left of the centre spot,
  // because they are playing towards their own half.
  const kickingRight = attacksRight(state, kickingTeam);
  const kickerX = PITCH.width / 2 - (kickingRight ? 1.4 : -1.4);
  const mateX = PITCH.width / 2 - (kickingRight ? 4.5 : -4.5);
  const otherX = PITCH.width / 2 + (kickingRight ? 4.5 : -4.5);
  for (const p of state.players) {
    if (p.team === kickingTeam && p.role === 'forward') {
      p.x = kickerX;
      p.y = PITCH.height / 2;
    } else if (p.role === 'keeper') {
      // The keeper stays on their own goal line, in the middle of it.
      p.x = p.homeX;
      p.y = PITCH.height / 2;
    } else if (p.team === kickingTeam) {
      p.x = mateX;
      p.y = PITCH.height / 2 + (p.homeY - PITCH.height / 2) * 0.9;
    } else {
      p.x = otherX;
      p.y = PITCH.height / 2 + (p.homeY - PITCH.height / 2) * 0.9;
    }
  }
}

/**
 * The sides change ends at half-time. Every player's place on the pitch is mirrored about
 * the centre of the ground, and their formation spot is updated to match, so the shape of
 * the side is the one they started with, only on the other side of the pitch.
 */
function changeEnds(state) {
  for (const p of state.players) {
    p.homeX = PITCH.width - p.homeX;
    p.homeY = PITCH.height - p.homeY;
    p.x = PITCH.width - p.x;
    p.y = PITCH.height - p.y;
    p.vx = -p.vx;
    p.vy = -p.vy;
    p.facing = p.team === 'home' ? -90 : 90;
    // The second half is played on fresh legs.
    p.stamina = PLAYER.staminaMax;
    p.tackleTimer = 0;
    p.touchTimer = 0;
    p.action = 'hold';
    p.intent = 0;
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
        changeEnds(state);
        state.half = 2;
        state.phase = PHASE.KICKOFF;
        state.phaseTimer = MATCH.kickoffDelay;
        state.kickingTeam = 'away';
        state.banner = { text: 'SECOND HALF', sub: `${clubOf(state, 'away').name} get the second half under way`, timer: MATCH.kickoffDelay };
      }
    }
    return;
  }

  if (state.phase === PHASE.SHOOTOUT) {
    // The shootout settles a drawn match. The human's kick comes from the same input as
    // the rest of the game: the mouse aims, the shoot key strikes.
    const shootout = state.shootout;
    if (!shootout) {
      state.phase = PHASE.FULL_TIME;
      return;
    }
    const humanTurn = shootout.turn === state.humanTeam;
    // The ball is still live during a penalty: it travels, it bounces, it can be saved.
    stepBall(ball, dt);
    // The banner says what the last kick was, and then it goes: the penalty is the thing
    // on the screen, not a notice over it.
    if (state.banner) {
      state.banner.timer -= dt;
      if (state.banner.timer <= 0) state.banner = null;
    }
    const over = stepShootout(state, shootout, dt, humanTurn ? humanInput : null);
    if (over) {
      state.phase = PHASE.FULL_TIME;
      const home = clubOf(state, 'home');
      const away = clubOf(state, 'away');
      const winner = shootout.home > shootout.away ? 'home' : 'away';
      const verdict = winner === 'home' ? `${home.name} win it` : `${away.name} win it`;
      state.banner = {
        text: 'FULL TIME',
        sub: `${home.short} ${state.score.home} - ${state.score.away} ${away.short} — ${verdict} on penalties (${shootout.home} - ${shootout.away})`,
        timer: 999,
        big: true,
      };
    }
    return;
  }

  state.phaseTimer -= dt;
  state.challengeTimer = Math.max(0, state.challengeTimer - dt);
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
        const dir = attacksRight(state, state.kickingTeam) ? 1 : -1;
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
    // The human plays the player nearest the ball, so the human's own decision and the
    // computer's decision for that player are both honoured: the human's wins.
    if (p === state.controlled && humanInput) {
      input = humanInput;
      p.action = humanInput.action ?? 'move';
      if (humanInput.aim) p.aim = humanInput.aim;
    } else {
      input = p.team === 'home' ? aiInputs.get(p) : aiAway.get(p);
      if (!input) input = { x: 0, y: 0, sprint: false };
      if (input.action) p.action = input.action;
      // The computer's own aim: where it wants to pass it, or where it wants to shoot it.
      if (input.aim) p.aim = input.aim;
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

  // The goal lines: a goal, a post, or the ball out of play. The loop walks the two goal
  // lines by their x; the side that scores in a goal is the side that is attacking it, which
  // swaps at half-time when the sides change ends.
  const halfMouth = PITCH.goalWidth / 2;
  const inMouth = Math.abs(ball.y - h / 2) < halfMouth - r * 0.4;
  const lowEnough = ball.z < PITCH.goalHeight - r;

  for (const goalX of [0, w]) {
    const dir = goalX === 0 ? 1 : -1;
    const crossed = goalX === 0 ? ball.x - r < goalX : ball.x + r > goalX;
    if (!crossed) continue;
    // The side that attacks this goal line is the one that scores in it.
    const scoringTeam = teamAttackingGoal(state, goalX);

    if (inMouth && lowEnough) {
      // The ball is in the goal: it settles in the net.
      const netX = goalX + dir * PITCH.goalDepth * 0.55;
      ball.x = netX;
      ball.vx *= 0.2;
      ball.vy *= 0.35;
      ball.vz = 0;
      ball.z = 0;
      scoreGoal(state, scoringTeam);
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
    outOfPlay(state, goalX, 'goal-line');
  }
}

/** The ball's collision with the players: a touch, a tackle, a keeper's hands. */
function resolveBallContacts(state, dt) {
  const ball = state.ball;
  // The owner is the player the ball is actually at the feet of. If the ball has run away
  // from whoever touched it last, there is no owner and anybody may pick it up.
  const owner = ballOwner(state);

  // The player who has the ball keeps it while it stays within their reach. The ball is
  // only picked up by somebody else once it is loose, so a game is won by getting the ball
  // and holding it, not by standing near it.
  const ownerHasIt = owner !== null;

  // The players who can get to the ball are put in order of how near they are, so that
  // two players arriving together are resolved by who got there first.
  const near = [];
  for (const p of state.players) {
    const reach = p.role === 'keeper' ? PLAYER.keeperReach : PLAYER.controlRadius;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < reach + BALL.radius + PLAYER.radius) near.push({ p, d });
  }
  near.sort((a, b) => a.d - b.d);

  for (const { p } of near) {
    const reach = p.role === 'keeper' ? PLAYER.keeperReach : PLAYER.controlRadius;
    const d = dist(p.x, p.y, ball.x, ball.y);
    const touching = ball.z <= PLAYER.radius + 0.35;

    // The owner keeps the ball; everybody else may only pick up a loose one. A keeper is
    // the exception: their hands can take a ball that is on its way in, which is how a
    // shot is saved.
    const mayTake = p === owner || !ownerHasIt || p.role === 'keeper';
    // A player who is carrying the ball may not touch it again straight away, but a player
    // who has decided to pass it or shoot it does not have to wait: the decision is what
    // the touch is for.
    const acting = p.action === 'shoot' || p.action === 'pass' || p.action === 'clear' || p.action === 'keeperClear';
    const canTouch = acting || p.touchTimer <= 0;
    if (touching && d < reach + BALL.radius && canTouch && mayTake) {
      // A keeper meeting a ball that is coming at them fast cannot hold it: the ball is
      // pushed away, and the crowd sees a save.
      if (p.role === 'keeper' && ballSpeed(ball) > 11 && p !== owner) {
        parryBall(state, p);
        continue;
      }
      handleTouch(state, p);
      continue;
    }

    // A body in the way of the ball pushes it, at the pace of that body. The push is only
    // as big as the closing speed, so a ball cannot be punted away every time a player
    // brushes past it.
    if (touching && d < PLAYER.radius + BALL.radius) {
      const nx = (ball.x - p.x) / (d || 1);
      const ny = (ball.y - p.y) / (d || 1);
      // How fast the body is closing on the ball, along the line between them. A body only
      // pushes a ball that is moving away more slowly than the body is coming: a ball that
      // has just been struck is not shoved back by the boot that struck it.
      const closing = (p.vx - ball.vx) * nx + (p.vy - ball.vy) * ny;
      if (closing < 0 && -closing > 2) {
        const impulse = -closing * 0.45;
        ball.vx += nx * impulse;
        ball.vy += ny * impulse;
        if (!ownerHasIt || p === owner) {
          ball.lastTouch = p;
          ball.lastTouchTeam = p.team;
        }
      }
    }
  }

  // A player who is carrying the ball keeps it at their feet: the ball is placed just in
  // front of them every step, so that it travels with them instead of running away. A
  // ball that has just been struck or passed is not carried, so it is left to travel.
  if (owner && owner.action === 'carry' && ballSpeed(ball) < 6) {
    const dx = owner.vx;
    const dy = owner.vy;
    const d = Math.hypot(dx, dy);
    if (d > 0.1) {
      const ux = dx / d;
      const uy = dy / d;
      const ahead = PLAYER.radius + BALL.radius * 0.55;
      ball.x = owner.x + ux * ahead;
      ball.y = owner.y + uy * ahead;
      ball.vx = ux * owner.speed;
      ball.vy = uy * owner.speed;
    }
  }

  resolveTackles(state);
}

/**
 * The player the ball is at the feet of, or null when the ball is loose. The last player to
 * touch the ball is the owner only while the ball is still within their reach.
 */
function ballOwner(state) {
  const ball = state.ball;
  const last = ball.lastTouch;
  if (!last) return null;
  const reach = (last.role === 'keeper' ? PLAYER.keeperReach : PLAYER.controlRadius) + BALL.radius;
  if (dist(last.x, last.y, ball.x, ball.y) > reach + 0.3) return null;
  return last;
}

/**
 * A keeper's save: the ball is pushed away from the goal, along the line between the
 * keeper and the ball, and the crowd is told.
 */
function parryBall(state, keeper) {
  const ball = state.ball;
  const dx = (ball.x - keeper.x) / (dist(keeper.x, keeper.y, ball.x, ball.y) || 1);
  const dy = (ball.y - keeper.y) / (dist(keeper.x, keeper.y, ball.x, ball.y) || 1);
  const away = keeper.team === 'home' ? 1 : -1;
  // The ball goes out to the side, away from the goal.
  ball.vx = away * (4 + Math.abs(dx) * 6);
  ball.vy = (dy >= 0 ? 1 : -1) * 9;
  ball.vz = 3.2;
  ball.z = Math.max(ball.z, 0.2);
  ball.lastTouch = keeper;
  ball.lastTouchTeam = keeper.team;
  keeper.touchTimer = PLAYER.touchCooldown;
  state.lastEvent = EVENT.SAVE;
  state.lastEventTeam = keeper.team;
  state.banner = { text: 'SAVED!', sub: `${keeper.name} pushes it away`, timer: 1.5 };
}

/**
 * The tackle: a player who is close to the ball's owner and moving at them can win it.
 * Winning it cleanly gives the ball to the tackler; a mistimed tackle gives it to the
 * owner instead. Either way the ball is loose for a moment.
 */
function resolveTackles(state) {
  const ball = state.ball;
  const owner = ballOwner(state);
  if (!owner) return;

  // The players who can make a challenge are put in order of how near they are to the
  // owner, so that when two players arrive at the same time the one who got there first
  // makes the challenge, rather than the one who comes first in the list of players.
  const challengers = [];
  for (const p of state.players) {
    if (p.team === owner.team) continue;
    if (p.tackleTimer > 0) continue;
    if (p.touchTimer > 0) continue;
    // A tackle is a lunge: the player has to be going at the ball.
    if (p.speed < 4) continue;
    const d = dist(p.x, p.y, owner.x, owner.y);
    if (d > PLAYER.tackleRadius + PLAYER.radius) continue;
    // The player has to be going towards the ball, not merely standing near it. A player
    // holding their position is not making a challenge.
    const towards = (p.vx * (owner.x - p.x) + p.vy * (owner.y - p.y)) / (d || 1);
    if (towards < 0.5) continue;
    // Only one challenge at a time for the whole side: a scramble of six lunging players
    // is not a football match.
    if (state.challengeTimer > 0) continue;
    challengers.push({ p, d });
  }
  if (challengers.length === 0) return;
  challengers.sort((a, b) => a.d - b.d);

  {
    const { p, d } = challengers[0];

    p.tackleTimer = PLAYER.tackleCooldown;
    state.challengeTimer = PLAYER.challengeCooldown;
    state.tackles[p.team] += 1;
    state.lastEvent = EVENT.TACKLE;
    state.lastEventTeam = p.team;

    // The tackler wins the ball if they got there first.
    const won = d < PLAYER.tackleRadius * 0.7;
    if (won) {
      ball.lastTouch = p;
      ball.lastTouchTeam = p.team;
      // The ball breaks away from the challenge.
      const dx = (ball.x - p.x) / (d || 1);
      const dy = (ball.y - p.y) / (d || 1);
      ball.vx = dx * 6;
      ball.vy = dy * 6;
      ball.vz = 0;
      p.touchTimer = PLAYER.touchCooldown;
      owner.touchTimer = PLAYER.touchCooldown;
    } else {
      // A mistimed challenge knocks the ball loose the other way.
      const dx = (ball.x - owner.x) / (d || 1);
      const dy = (ball.y - owner.y) / (d || 1);
      ball.vx = dx * 4;
      ball.vy = dy * 4;
      p.touchTimer = PLAYER.touchCooldown;
    }
  }
}

/** A player touches the ball: they take it, pass it, shoot it or clear it. */
function handleTouch(state, p) {
  const ball = state.ball;
  const action = p.action;
  const attackingRight = attacksRight(state, p.team);
  const goalX = targetGoalX(state, p.team);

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

  if (action === 'keeperClear') {
    // A keeper with nobody to pass to puts the ball up the pitch along the ground, so
    // that it reaches a team-mate rather than sailing over everybody and coming back.
    const dir = attackingRight ? 1 : -1;
    kickBall(ball, dir, (PITCH.height / 2 - p.y) * 0.06, KICK.clearSpeed * 0.75, 0, p);
    p.touchTimer = PLAYER.touchCooldown;
    state.lastEvent = EVENT.PASS;
    state.lastEventTeam = p.team;
    return;
  }

  // Otherwise the player takes the ball along with them: it sits at their feet. The ball
  // is placed just in front of the player, in the way they are running. A player who is
  // standing still keeps the ball where it is: a ball that rolled away from a player who
  // had not moved would be a ball nobody asked for.
  const dx = p.vx;
  const dy = p.vy;
  const d = Math.hypot(dx, dy);
  const ux = d > 0.1 ? dx / d : 0;
  const uy = d > 0.1 ? dy / d : 0;
  // The ball is at the player's feet, a little ahead of them in the way they are running.
  const ahead = PLAYER.radius + BALL.radius * 0.55;
  ball.x = p.x + ux * ahead;
  ball.y = p.y + uy * ahead;
  ball.vx = p.vx;
  ball.vy = p.vy;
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
function outOfPlay(state, goalX, kind) {
  const ball = state.ball;
  const lastTeam = ball.lastTouchTeam ?? 'home';
  const otherTeam = lastTeam === 'home' ? 'away' : 'home';

  // Which goal line it left by: the one at `goalX`.
  const dir = goalX === 0 ? 1 : -1;

  // The side that took the last touch was attacking this goal if they were attacking it.
  const attackingThatGoal = lastTeam === teamAttackingGoal(state, goalX);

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
  state.clock = 0;
  const home = clubOf(state, 'home');
  const away = clubOf(state, 'away');
  if (state.score.home === state.score.away) {
    // A drawn match is settled by a penalty shootout.
    state.phase = PHASE.SHOOTOUT;
    state.shootout = createShootout(state);
    state.banner = {
      text: 'PENALTIES',
      sub: `Level at ${state.score.home} - ${state.score.away}. ${home.name} shoot first.`,
      timer: 2.6,
      big: true,
    };
    state.lastEvent = EVENT.WHISTLE;
    return;
  }
  state.phase = PHASE.FULL_TIME;
  const verdict = state.score.home > state.score.away
    ? `${home.name} win it`
    : `${away.name} win it`;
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
