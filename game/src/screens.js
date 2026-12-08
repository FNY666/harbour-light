// The screens: the title card, the half-time card and the full-time card. They are drawn on
// the same canvas as the pitch, so the game never leaves the page.

import { MATCH } from './config.js';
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
  // A dark wash over the pitch, so the card reads clearly.
  const wash = ctx.createLinearGradient(0, 0, 0, height);
  wash.addColorStop(0, 'rgba(4,10,18,0.86)');
  wash.addColorStop(0.5, 'rgba(6,14,24,0.74)');
  wash.addColorStop(1, 'rgba(4,10,18,0.90)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);

  const cx = width / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // The name of the game, in the club's colours.
  const top = height * 0.17;
  ctx.fillStyle = '#f4f9ff';
  ctx.font = '800 82px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('HARBOUR LIGHT', cx, top);

  // A rule under the title, in the two clubs' colours.
  const ruleW = 420;
  ctx.fillStyle = MATCH.home.kit.trim;
  ctx.fillRect(cx - ruleW / 2, top + 40, ruleW / 2, 3);
  ctx.fillStyle = MATCH.away.kit.trim;
  ctx.fillRect(cx, top + 40, ruleW / 2, 3);

  ctx.fillStyle = '#6fd3ff';
  ctx.font = '600 24px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('THE FLOODLIT FIVE-A-SIDE', cx, top + 64);

  // The two clubs, side by side.
  const home = clubOf(state, 'home');
  const away = clubOf(state, 'away');
  const badgeY = height * 0.44;
  drawClubBadge(ctx, home, cx - 200, badgeY);
  drawClubBadge(ctx, away, cx + 200, badgeY);

  ctx.fillStyle = '#c9dced';
  ctx.font = '700 30px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('v', cx, badgeY);

  // The line under it.
  ctx.fillStyle = '#9fc3dd';
  ctx.font = '500 20px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('Three minutes a half. The highest score wins.', cx, badgeY + 84);

  // The prompt.
  const pulse = 0.72 + 0.28 * Math.sin(time * 3);
  ctx.fillStyle = `rgba(255,216,94,${pulse})`;
  ctx.font = '700 30px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('PRESS SPACE TO KICK OFF', cx, badgeY + 132);

  drawControls(ctx, width, height, 0.95);
}

/** One club's badge: its colours, its name and its initials. */
function drawClubBadge(ctx, club, x, y) {
  const w = 224;
  const h = 118;
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(x - w / 2, y - h / 2, w, h);
  ctx.strokeStyle = club.kit.trim;
  ctx.lineWidth = 3;
  ctx.strokeRect(x - w / 2, y - h / 2, w, h);

  // The shirt, drawn as a simple shape.
  ctx.fillStyle = club.kit.shirt;
  ctx.beginPath();
  ctx.moveTo(x - 30, y - 36);
  ctx.lineTo(x - 14, y - 46);
  ctx.lineTo(x + 14, y - 46);
  ctx.lineTo(x + 30, y - 36);
  ctx.lineTo(x + 22, y + 6);
  ctx.lineTo(x - 22, y + 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = club.kit.trim;
  ctx.lineWidth = 3;
  ctx.stroke();

  // The club's shorts colour, as a bar under the shirt.
  ctx.fillStyle = club.kit.shorts;
  ctx.fillRect(x - 20, y + 8, 40, 7);

  ctx.fillStyle = '#eaf2fb';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 22px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(club.name, x, y + 34);
  ctx.fillStyle = '#8fa6bd';
  ctx.font = '600 13px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(club.short, x, y + 54);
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
  ctx.font = '800 58px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('FULL TIME', cx, height * 0.2);

  ctx.fillStyle = '#f2f7fc';
  ctx.font = '700 92px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(`${state.score.home}  -  ${state.score.away}`, cx, height * 0.32);

  ctx.fillStyle = '#c9dced';
  ctx.font = '600 24px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(`${home.name}  v  ${away.name}`, cx, height * 0.42);

  // The scorers, in the colours of the sides they scored for.
  let y = height * 0.52;
  ctx.font = '600 18px "Arial Narrow", Arial, sans-serif';
  if (scorers.length === 0) {
    ctx.fillStyle = '#7f9ab2';
    ctx.fillText('Nobody found the net.', cx, y);
  } else {
    for (const scorer of scorers.slice(-6)) {
      ctx.fillStyle = scorer.team === 'home' ? MATCH.home.kit.trim : MATCH.away.kit.trim;
      ctx.fillText(scorer.text, cx, y);
      y += 27;
    }
  }

  // The way to play again.
  const pulse = 0.7 + 0.3 * Math.sin(time * 3);
  ctx.fillStyle = `rgba(255,216,94,${pulse})`;
  ctx.font = '700 27px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('PRESS R FOR THE REMATCH', cx, height * 0.84);
}

/** The dark wash behind a card. */
function drawScrim(ctx, width, height) {
  ctx.fillStyle = 'rgba(4,10,18,0.80)';
  ctx.fillRect(0, 0, width, height);
}
