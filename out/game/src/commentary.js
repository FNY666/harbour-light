// The commentator: a line of text for whatever just happened, written in the language of the
// game. It reads the match and says the obvious thing about it.

import { MATCH } from './config.js';
import { EVENT, clubOf, PHASE } from './match.js';
import { dist } from './geometry.js';

const LINES = {
  goal: [
    'The net bulges! {name} puts it away!',
    'It is in! {name} with the finish!',
    'Goal! {name} buries it past the keeper!',
    'The crowd is on its feet — {name} scores!',
  ],
  shot: [
    '{name} lets fly from distance!',
    'Struck well by {name}!',
    '{name} shoots — the keeper has to be careful!',
  ],
  pass: [
    'A neat pass from {name}.',
    '{name} keeps it moving.',
    'The ball is worked on by {name}.',
  ],
  save: [
    'The keeper gets a hand to it!',
    'Saved! What a stop.',
    'The keeper stands tall.',
  ],
  tackle: [
    'A firm challenge from {name}, and the ball breaks loose.',
    'Won cleanly there by {name}.',
    'The tackle is fair, and the ball is loose.',
  ],
  post: [
    'Off the woodwork! Inches away!',
    'The frame rings! The crowd groans.',
    'The keeper would not want to see that.',
  ],
  whistle: [
    "The referee's whistle goes.",
    'A pause in the game.',
  ],
};

const COMMENT = {
  lateGoal: 'Late in the game, and it counts for everything.',
  pressure: 'They are piling on the pressure.',
  timeWinding: 'The clock is running down.',
};

/** A random line from a list, chosen by the random number generator the match carries. */
function choose(random, list) {
  return list[Math.floor(random() * list.length) % list.length];
}

/**
 * Read the match and say what happened. Returns the line, or an empty string when nothing
 * worth saying happened.
 */
export function commentate(state, random, previousEvent) {
  const ball = state.ball;
  const last = state.lastEvent;
  const scorer = state.scorers[state.scorers.length - 1];

  if (last === EVENT.GOAL && previousEvent !== EVENT.GOAL) {
    const club = clubOf(state, state.lastEventTeam);
    const line = choose(random, LINES.goal)
      .replace('{name}', scorer ? scorer.name : club.name)
      .replace('{club}', club.name);
    const late = state.clock < 30 ? ` ${COMMENT.lateGoal}` : '';
    return line + late;
  }

  if (last === EVENT.SHOT && previousEvent !== EVENT.SHOT) {
    return choose(random, LINES.shot).replace('{name}', ball.lastTouch ? ball.lastTouch.name : 'the striker');
  }

  if (last === EVENT.PASS && previousEvent !== EVENT.PASS) {
    return choose(random, LINES.pass).replace('{name}', ball.lastTouch ? ball.lastTouch.name : 'the midfielder');
  }

  if (last === EVENT.POST && previousEvent !== EVENT.POST) {
    return choose(random, LINES.post);
  }

  if (last === EVENT.SAVE && previousEvent !== EVENT.SAVE) {
    const keeper = ball.lastTouch;
    return choose(random, LINES.save).replace('{name}', keeper ? keeper.name : 'the keeper');
  }

  if (last === EVENT.TACKLE && previousEvent !== EVENT.TACKLE) {
    const taker = ball.lastTouch;
    return choose(random, LINES.tackle).replace('{name}', taker ? taker.name : 'the defender');
  }

  if (state.clock <= 15 && state.clock > 0 && previousEvent !== 'late') {
    return COMMENT.timeWinding;
  }

  return '';
}

/** The one-line summary shown on the title and the end-of-match card. */
export function matchSummary(state) {
  const home = clubOf(state, 'home');
  const away = clubOf(state, 'away');
  const total = state.possessionTime.home + state.possessionTime.away;
  const possession = total > 0 ? Math.round((state.possessionTime.home / total) * 100) : 50;
  return `${home.short} ${state.score.home} - ${state.score.away} ${away.short} · ${possession}% possession · ${state.shots.home + state.shots.away} shots`;
}

/** The scorers' list for the end-of-match card. */
export function scorerLines(state) {
  return state.scorers.map((s) => ({
    text: `${s.own ? 'OG ' : ''}${s.name} ${s.minute}'`,
    team: s.team,
  }));
}
