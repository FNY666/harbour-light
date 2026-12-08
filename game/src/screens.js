// The screens: the title card, the half-time card and the full-time card. They are drawn on
// the same canvas as the pitch, so the game never leaves the page.

import { GROUND, MATCH } from './config.js';
import { clubOf } from './match.js';
import { drawControls } from './render.js';

export const SCREEN = {
  TITLE: 'title',
  HALF: 'half',
  FULL: 'full',
  PLAY: 'play',
};

/** The title card: the name of the game, the two clubs and the controls. */
export function drawTitle(ctx, state, width, height, time) {
  ctx.fillStyle = 'rgba(4,10,18,0.72)';
  ctx.fillRect(0, 0, width, height);

  const cx = width / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // The name of the game.
  ctx.fillStyle = '#f4f9ff';
  ctx.font = '800 74px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('HARBOUR LIGHT', cx, height * 0.24);
  ctx.fillStyle = '#6fd3ff';
  ctx.font = '600 25px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('THE FLOODLIT FIVE-A-SIDE', cx, height * 0.24 + 48);

  // The two clubs, side by side.
  const home = clubOf(state, 'home');
  const away = clubOf(state, 'away');
  drawClubBadge(ctx, home, cx - 190, height * 0.46);
  drawClubBadge(ctx, away, cx + 190, height * 0.46);

  ctx.fillStyle = '#c9dced';
  ctx.font = '500 17px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('v', cx, height * 0.46);

  // The line under it.
  ctx.fillStyle = '#9fc3dd';
  ctx.font = '500 20px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('Three minutes a half. The highest score wins.', cx, height * 0.46 + 76);

  // The prompt.
  const pulse = 0.72 + 0.28 * Math.sin(time * 3);
  ctx.fillStyle = `rgba(255,216,94,${pulse})`;
  ctx.font = '700 28px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('PRESS SPACE TO KICK OFF', cx, height * 0.46 + 128);

  drawControls(ctx, width, height, 0.92);
}

/** One club's badge: its colours, its name and its initials. */
function drawClubBadge(ctx, club, x, y) {
  const w = 210;
  const h = 108;
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fillRect(x - w / 2, y - h / 2, w, h);
  ctx.strokeStyle = club.kit.trim;
  ctx.lineWidth = 3;
  ctx.strokeRect(x - w / 2, y - h / 2, w, h);

  // The shirt, drawn as a simple shape.
  ctx.fillStyle = club.kit.shirt;
  ctx.beginPath();
  ctx.moveTo(x - 26, y - 34);
  ctx.lineTo(x - 12, y - 42);
  ctx.lineTo(x + 12, y - 42);
  ctx.lineTo(x + 26, y - 34);
  ctx.lineTo(x + 20, y + 4);
  ctx.lineTo(x - 20, y + 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = club.kit.trim;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#eaf2fb';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 20px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(club.name, x, y + 28);
  ctx.fillStyle = '#8fa6bd';
  ctx.font = '500 13px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(club.short, x, y + 48);
}

/** The half-time card: the score so far and the teams going back out. */
export function drawHalfTime(ctx, state, width, height) {
  drawScrim(ctx, width, height);
  const cx = width / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd85e';
  ctx.font = '800 54px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('HALF TIME', cx, height * 0.38);
  ctx.fillStyle = '#f2f7fc';
  ctx.font = '700 74px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(`${state.score.home}  -  ${state.score.away}`, cx, height * 0.48);
  ctx.fillStyle = '#9fc3dd';
  ctx.font = '500 20px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('The sides change ends for the second half.', cx, height * 0.57);
}

/** The full-time card: the score, the scorers and the way to play again. */
export function drawFullTime(ctx, state, width, height, scorers, time) {
  drawScrim(ctx, width, height);
  const cx = width / 2;
  const home = clubOf(state, 'home');
  const away = clubOf(state, 'away');

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd85e';
  ctx.font = '800 54px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('FULL TIME', cx, height * 0.22);

  ctx.fillStyle = '#f2f7fc';
  ctx.font = '700 84px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(`${state.score.home}  -  ${state.score.away}`, cx, height * 0.34);

  ctx.fillStyle = '#c9dced';
  ctx.font = '600 22px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(`${home.name}  v  ${away.name}`, cx, height * 0.43);

  // The scorers.
  let y = height * 0.51;
  ctx.font = '500 17px "Arial Narrow", Arial, sans-serif';
  if (scorers.length === 0) {
    ctx.fillStyle = '#7f9ab2';
    ctx.fillText('Nobody found the net.', cx, y);
  } else {
    for (const scorer of scorers.slice(-6)) {
      ctx.fillStyle = scorer.team === 'home' ? MATCH.home.kit.trim : MATCH.away.kit.trim;
      ctx.fillText(scorer.text, cx, y);
      y += 25;
    }
  }

  // The way to play again.
  const pulse = 0.7 + 0.3 * Math.sin(time * 3);
  ctx.fillStyle = `rgba(255,216,94,${pulse})`;
  ctx.font = '700 26px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('PRESS R FOR THE REMATCH', cx, height * 0.82);
}

/** The dark wash behind a card. */
function drawScrim(ctx, width, height) {
  ctx.fillStyle = 'rgba(4,10,18,0.78)';
  ctx.fillRect(0, 0, width, height);
}
