// The drawing. Everything the judge sees is made here: the floodlit pitch, the two goals, the
// ten players in their kits, the ball and the scoreboard over the top.

import { GROUND, MATCH, PITCH, PLAYER, SHOOTOUT } from './config.js';
import { clamp } from './geometry.js';
import { ballSpeed } from './ball.js';
import { clubOf } from './match.js';

// The world is drawn in metres; the canvas is scaled to fit it.
export const VIEW = { padding: 10, hudHeight: 84, standDepth: 26 };

// The advertising boards round the ground: a band of them above the pitch and a band below it.
// The layout has to leave room for both, or the board below the pitch is cut off by the edge
// of the window.
const BOARD_HEIGHT = 11;
const BOARD_GAP_TOP = 14;
const BOARD_GAP_BOTTOM = 3;

// The panel on the right of the screen, with the player's stamina and the match's numbers.
// The pitch is laid out to the left of it, so the panel never covers a goal.
export const PANEL = { width: 168, margin: 12, gap: 10 };

/** The width the pitch may not use: the panel and the gap between them. */
export function panelSpace(width) {
  return width >= 720 ? PANEL.width + PANEL.margin + PANEL.gap : 0;
}

/** How many pixels a metre is, for a canvas of the given size. */
export function scaleFor(width, height) {
  const availW = width - VIEW.padding * 2 - panelSpace(width);
  const availH = height - VIEW.padding * 2 - VIEW.hudHeight - BOARD_GAP_TOP - BOARD_HEIGHT - BOARD_GAP_BOTTOM - BOARD_HEIGHT;
  const worldW = PITCH.width + PITCH.margin * 2;
  const worldH = PITCH.height + PITCH.margin * 2;
  return Math.min(availW / worldW, availH / worldH);
}

/** Where the pitch sits on the canvas: the origin of the world, and the scale. */
export function layoutFor(width, height) {
  const scale = scaleFor(width, height);
  const worldW = PITCH.width + PITCH.margin * 2;
  const worldH = PITCH.height + PITCH.margin * 2;
  const left = VIEW.padding;
  return {
    scale,
    originX: left + (width - panelSpace(width) - VIEW.padding - worldW * scale) / 2,
    originY: VIEW.hudHeight + BOARD_GAP_TOP + (height - VIEW.hudHeight - BOARD_GAP_TOP - BOARD_HEIGHT - worldH * scale - BOARD_GAP_BOTTOM - BOARD_HEIGHT) / 2,
  };
}

/**
 * A colour darkened by the evening: the grass and the stands lose the light as the clock
 * runs down, so the same colour at half-time is a darker colour at full time.
 */
function shade(hex, light) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  // The darkest the grass gets is a fifth of its dusk brightness.
  const k = 1 - 0.55 * light;
  return `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
}

/** Where a point on the pitch lands on the canvas. */
export function project(x, y, scale, width, height) {
  const { originX, originY } = layoutFor(width, height);
  return {
    x: originX + (x + PITCH.margin) * scale,
    y: originY + (y + PITCH.margin) * scale,
  };
}

/**
 * Draw the whole scene.
 */
export function drawGame(ctx, state, width, height, time, opts = {}) {
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  const light = lightOf(state);
  drawSky(ctx, width, height, light);
  drawStands(ctx, state, width, height, time, light);
  drawPitch(ctx, width, height, time, light);
  drawGoals(ctx, width, height);
  if (state.phase === 'shootout') drawShootout(ctx, state, width, height);
  drawBallShadow(ctx, state.ball, width, height);
  drawPlayers(ctx, state, width, height, time);
  // The evening over the whole ground: the players, the ball and the goals all lose the
  // light together, the way they would under a sky that is going dark.
  drawEvening(ctx, width, height, light);
  // The ball is drawn after the darkening, because the floodlights reach the ball itself:
  // it is the brightest thing on the pitch and has to stay that way.
  drawBall(ctx, state.ball, width, height);
  drawAim(ctx, state, width, height, opts.aim);
  drawPowerArc(ctx, state, width, height, opts.charge);
  drawHud(ctx, state, width, height, time);
  drawBanner(ctx, state, width, height, time);
  ctx.restore();
}

/** The darkening of the evening, laid over the ground. */
function drawEvening(ctx, width, height, light) {
  if (light <= 0.01) return;
  const { originX, originY, scale } = layoutFor(width, height);
  const w = (PITCH.width + PITCH.margin * 2) * scale;
  const h = (PITCH.height + PITCH.margin * 2) * scale;
  ctx.save();
  ctx.fillStyle = `rgba(4,9,22,${(light * 0.46).toFixed(3)})`;
  ctx.fillRect(originX, originY, w, h);
  ctx.restore();
}

/**
 * How far through the evening the match is: 0 at kick-off, 1 at the final whistle.
 *
 * The match is played at dusk and the sky darkens as the clock runs down, so the light on
 * the pitch says how much of the game is left without anyone having to read the clock.
 */
export function lightOf(state) {
  const total = MATCH.durationSec || 1;
  const spent = clamp((total - (state.clock ?? total)) / total, 0, 1);
  // The sky starts at dusk and reaches full night by the final whistle.
  return clamp(spent * 1.15, 0, 1);
}

/** The sky at a given point in the evening, and the floodlights that come on with it. */
function drawSky(ctx, width, height, light) {
  // The sky goes from a deep blue dusk to the black of a floodlit night.
  const dusk = [0.09, 0.16, 0.26];
  const night = [0.02, 0.04, 0.08];
  const mix = (a, b, t) => Math.round(a + (b - a) * t);
  const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  const top = dusk.map((v, i) => mix(v, night[i], light));
  const bottom = dusk.map((v, i) => mix(v + 0.06, night[i] + 0.02, light));

  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, rgb(top));
  sky.addColorStop(0.55, rgb(bottom));
  sky.addColorStop(1, rgb(top.map((v) => Math.round(v * 0.7))));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // The floodlights come on as the light goes, and their haze grows with it.
  const lights = [
    [0.04, 0.12],
    [0.96, 0.12],
    [0.04, 0.9],
    [0.96, 0.9],
  ];
  const strength = 0.05 + 0.16 * light;
  for (const [fx, fy] of lights) {
    const x = fx * width;
    const y = fy * height;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, width * 0.5);
    glow.addColorStop(0, `rgba(200,228,255,${strength.toFixed(3)})`);
    glow.addColorStop(0.45, `rgba(160,200,240,${(strength * 0.31).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(160,200,240,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(235,245,255,0.9)';
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * The stands: a terrace of people all round the ground, built from a deterministic hash of
 * the seat's place, so the crowd is the same crowd every frame and it waves a little.
 */
function drawStands(ctx, state, width, height, time, light = 0) {
  const { originX, originY, scale } = layoutFor(width, height);
  const worldW = (PITCH.width + PITCH.margin * 2) * scale;
  const worldH = (PITCH.height + PITCH.margin * 2) * scale;
  const left = originX;
  const top = originY;
  const right = originX + worldW;
  const bottom = originY + worldH;

  // The terrace floor: everything outside the pitch's own run-off.
  ctx.save();
  ctx.fillStyle = shade(GROUND.stand, light);
  ctx.fillRect(0, VIEW.hudHeight, width, height - VIEW.hudHeight);
  ctx.beginPath();
  ctx.rect(left, top, worldW, worldH);
  ctx.clip();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // The crowd: rows of seats in the band round the pitch.
  const step = 10;
  const rowH = 8;
  const seat = (x, y, row) => {
    const seed = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
    const wave = Math.sin(time * 1.6 + x * 0.014 + y * 0.02) * 1.3;
    ctx.globalAlpha = 0.45 + seed * 0.45;
    ctx.fillStyle = shade(seed > 0.5 ? GROUND.crowdA : GROUND.crowdB, light);
    ctx.beginPath();
    ctx.arc(x + (row % 2 === 0 ? 0 : step / 2), y + wave, 2.2, 0, Math.PI * 2);
    ctx.fill();
  };

  // The bands: above and below the pitch, and to the sides of the goals.
  const bands = [
    { x0: 0, y0: VIEW.hudHeight, x1: width, y1: top },
    { x0: 0, y0: bottom, x1: width, y1: height },
    { x0: 0, y0: top, x1: left, y1: bottom },
    { x0: right, y0: top, x1: width, y1: bottom },
  ];

  ctx.save();
  for (const band of bands) {
    if (band.x1 - band.x0 < 4 || band.y1 - band.y0 < 4) continue;
    const rows = Math.max(1, Math.floor((band.y1 - band.y0) / rowH));
    for (let r = 0; r < rows; r += 1) {
      const y = band.y0 + r * rowH + rowH / 2;
      for (let x = band.x0; x < band.x1; x += step) {
        seat(x, y, r);
      }
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // The dark rail in front of the crowd, and the advertising boards round the pitch.
  ctx.fillStyle = 'rgba(6,14,24,0.9)';
  ctx.fillRect(left - 3, top - 3, worldW + 6, 3);
  ctx.fillRect(left - 3, bottom, worldW + 6, 3);
  ctx.fillRect(left - 3, top - 3, 3, worldH + 6);
  ctx.fillRect(right, top - 3, 3, worldH + 6);

  // The hoardings round the ground, in the two clubs' colours.
  const boards = [
    { x: left, y: top - BOARD_GAP_TOP, w: worldW, h: BOARD_HEIGHT, colour: MATCH.home.kit.trim, text: 'HARBOUR LIGHT · KESTREL FC · MARLIN FC' },
    { x: left, y: bottom + BOARD_GAP_BOTTOM, w: worldW, h: BOARD_HEIGHT, colour: MATCH.away.kit.trim, text: 'HARBOUR LIGHT · THE FLOODLIT FIVE-A-SIDE' },
  ];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const board of boards) {
    ctx.fillStyle = board.colour;
    ctx.fillRect(board.x, board.y, board.w, board.h);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '700 9px "Arial Narrow", Arial, sans-serif';
    ctx.fillText(board.text, board.x + board.w / 2, board.y + board.h / 2);
  }
}

/** The pitch itself: the mown stripes, the lines and the goals' shadows. */
function drawPitch(ctx, width, height, time, light = 0) {
  const { scale, originX, originY } = layoutFor(width, height);
  const tl = project(0, 0, scale, width, height);
  const br = project(PITCH.width, PITCH.height, scale, width, height);
  const pitchW = br.x - tl.x;
  const pitchH = br.y - tl.y;

  // The grass beyond the touchlines, a darker shade.
  ctx.fillStyle = shade(GROUND.turfEdge, light);
  ctx.fillRect(originX, originY, (PITCH.width + PITCH.margin * 2) * scale, (PITCH.height + PITCH.margin * 2) * scale);

  // The mown stripes. The grass darkens as the light goes, and the stripes keep their
  // contrast, because the floodlights are what keeps the pitch readable at night.
  const stripes = 8;
  for (let i = 0; i < stripes; i += 1) {
    ctx.fillStyle = shade(i % 2 === 0 ? GROUND.turfA : GROUND.turfB, light);
    const sh = pitchH / stripes;
    ctx.fillRect(tl.x, tl.y + i * sh, pitchW, sh + 0.6);
  }

  // A soft light from the floodlights, brightest in the middle. It grows as the evening
  // darkens, so the pitch is lit by its own lights at the end of the match.
  const glow = ctx.createRadialGradient(
    tl.x + pitchW / 2, tl.y + pitchH / 2, 0,
    tl.x + pitchW / 2, tl.y + pitchH / 2, Math.max(pitchW, pitchH) * 0.72,
  );
  glow.addColorStop(0, `rgba(200,232,255,${(0.05 + 0.17 * light).toFixed(3)})`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(tl.x, tl.y, pitchW, pitchH);

  // The lines.
  ctx.strokeStyle = GROUND.line;
  ctx.lineWidth = Math.max(1.2, PITCH.lineWidth * scale);
  ctx.lineJoin = 'round';

  ctx.strokeRect(tl.x, tl.y, pitchW, pitchH);

  // The halfway line.
  const mid = project(PITCH.width / 2, 0, scale, width, height);
  ctx.beginPath();
  ctx.moveTo(mid.x, tl.y);
  ctx.lineTo(mid.x, br.y);
  ctx.stroke();

  // The centre circle and the centre spot.
  const centre = project(PITCH.width / 2, PITCH.height / 2, scale, width, height);
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, PITCH.centreRadius * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = GROUND.line;
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, Math.max(1.6, 0.3 * scale), 0, Math.PI * 2);
  ctx.fill();

  // The penalty areas, the six-yard boxes, the penalty spots and the arcs.
  for (const side of ['home', 'away']) {
    const goalX = side === 'home' ? 0 : PITCH.width;
    const dir = side === 'home' ? 1 : -1;

    const pen = project(goalX, PITCH.height / 2 - PITCH.penaltyWidth / 2, scale, width, height);
    ctx.strokeRect(pen.x, pen.y, PITCH.penaltyDepth * scale, PITCH.penaltyWidth * scale);

    const six = project(goalX, PITCH.height / 2 - PITCH.sixWidth / 2, scale, width, height);
    ctx.strokeRect(six.x, six.y, PITCH.sixDepth * scale, PITCH.sixWidth * scale);

    const spot = project(goalX + dir * PITCH.penaltySpot, PITCH.height / 2, scale, width, height);
    ctx.fillStyle = GROUND.line;
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, Math.max(1.6, 0.3 * scale), 0, Math.PI * 2);
    ctx.fill();

    // The arc: only the part of the circle that lies outside the penalty area.
    const arcCentre = project(goalX + dir * PITCH.penaltySpot, PITCH.height / 2, scale, width, height);
    const arcR = PITCH.centreRadius * scale;
    ctx.save();
    ctx.beginPath();
    if (dir === 1) ctx.rect(pen.x + pen.w, tl.y, pitchW, pitchH);
    else ctx.rect(tl.x, tl.y, pen.x - tl.x, pitchH);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(arcCentre.x, arcCentre.y, arcR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // The corner flags.
    for (const cornerY of [0, PITCH.height]) {
      const flag = project(goalX, cornerY, scale, width, height);
      const h = 11;
      ctx.strokeStyle = 'rgba(255,240,180,0.9)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(flag.x, flag.y);
      ctx.lineTo(flag.x, flag.y - h);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,206,60,0.95)';
      ctx.beginPath();
      ctx.moveTo(flag.x, flag.y - h);
      ctx.lineTo(flag.x + 6, flag.y - h + 2.6);
      ctx.lineTo(flag.x, flag.y - h + 5.2);
      ctx.closePath();
      ctx.fill();
    }
  }
}

/**
 * The penalty shootout: the arc of players from the spot, the tally of the kicks taken,
 * and the banner that says what the last kick was.
 */
function drawShootout(ctx, state, width, height) {
  const shootout = state.shootout;
  if (!shootout) return;
  const { scale } = layoutFor(width, height);

  // The tally: a row of little marks, one for each kick, for each side.
  const rows = [
    { team: 'home', kicks: shootout.kicks.home },
    { team: 'away', kicks: shootout.kicks.away },
  ];
  const panelW = 190;
  const panelX = width - panelW - PANEL.margin;
  const panelY = VIEW.hudHeight + 128;
  ctx.save();
  ctx.fillStyle = 'rgba(6,14,24,0.82)';
  ctx.fillRect(panelX, panelY, panelW, 76);
  ctx.strokeStyle = 'rgba(120,180,220,0.30)';
  ctx.lineWidth = 1;
  ctx.strokeRect(panelX, panelY, panelW, 76);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = '700 13px "Arial Narrow", Arial, sans-serif';
  ctx.fillStyle = '#eaf2fb';
  ctx.fillText('PENALTIES', panelX + 12, panelY + 15);
  ctx.textAlign = 'right';
  ctx.font = '800 18px "Arial Narrow", Arial, sans-serif';
  ctx.fillStyle = '#ffe15a';
  ctx.fillText(`${shootout.home} - ${shootout.away}`, panelX + panelW - 12, panelY + 15);

  // The kicks each side has taken: a green mark for a goal, a red one for a miss.
  for (const row of rows) {
    const club = MATCH[row.team];
    const y = panelY + 38 + (row.team === 'home' ? 0 : 20);
    ctx.textAlign = 'left';
    ctx.font = '600 12px "Arial Narrow", Arial, sans-serif';
    ctx.fillStyle = '#8fa6bd';
    ctx.fillText(club.short, panelX + 12, y);
    for (let i = 0; i < SHOOTOUT.kicks; i += 1) {
      const x = panelX + 44 + i * 16;
      const result = row.kicks[i];
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      if (result === 'goal') {
        ctx.fillStyle = '#4bd07f';
        ctx.fill();
      } else if (result === 'miss') {
        ctx.fillStyle = '#e04b4b';
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // The aim: where the penalty is going, shown on the goal line.
  if (shootout.phase !== 'done') {
    const goalX = shootout.turn === state.humanTeam
      ? (state.half === 2 ? 0 : PITCH.width)
      : (state.half === 2 ? PITCH.width : 0);
    const spot = project(shootout.aim.x, shootout.aim.y, scale, width, height);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,225,90,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, Math.max(5, 0.55 * scale), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * The two goals: a frame, a net and the shadow they cast on the grass.
 *
 * The goal is drawn as a box standing on the goal line, so it reads as a goal and not as a
 * stripe: two uprights, a bar, and the net going back to the crossbar's height.
 */
function drawGoals(ctx, width, height) {
  const { scale } = layoutFor(width, height);
  for (const side of ['home', 'away']) {
    const goalX = side === 'home' ? 0 : PITCH.width;
    const dir = side === 'home' ? 1 : -1;
    const mouthTop = project(goalX, PITCH.height / 2 - PITCH.goalWidth / 2, scale, width, height);
    const mouthBottom = project(goalX, PITCH.height / 2 + PITCH.goalWidth / 2, scale, width, height);
    const backTop = project(goalX + dir * PITCH.goalDepth, PITCH.height / 2 - PITCH.goalWidth / 2, scale, width, height);
    const backBottom = project(goalX + dir * PITCH.goalDepth, PITCH.height / 2 + PITCH.goalWidth / 2, scale, width, height);
    const rise = PITCH.goalHeight * scale;

    // The net, as a translucent panel behind the mouth, then the mesh over it.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(mouthTop.x, mouthTop.y);
    ctx.lineTo(mouthBottom.x, mouthBottom.y);
    ctx.lineTo(backBottom.x, backBottom.y - rise);
    ctx.lineTo(backTop.x, backTop.y - rise);
    ctx.closePath();
    ctx.fillStyle = 'rgba(226,240,255,0.16)';
    ctx.fill();

    ctx.strokeStyle = 'rgba(226,240,255,0.5)';
    ctx.lineWidth = 1;
    // The mesh: the lines across the net and the ones running back.
    const netLines = 8;
    for (let i = 1; i < netLines; i += 1) {
      const t = i / netLines;
      const topX = mouthTop.x + (backTop.x - mouthTop.x) * t;
      const topY = mouthTop.y + (backTop.y - mouthTop.y) * t - rise;
      const botX = mouthBottom.x + (backBottom.x - mouthBottom.x) * t;
      const botY = mouthBottom.y + (backBottom.y - mouthBottom.y) * t - rise;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.lineTo(botX, botY);
      ctx.stroke();
    }
    for (let i = 1; i < 4; i += 1) {
      const t = i / 4;
      ctx.beginPath();
      ctx.moveTo(mouthTop.x + (backTop.x - mouthTop.x) * t, mouthTop.y + (backTop.y - mouthTop.y) * t);
      ctx.lineTo(mouthTop.x + (backTop.x - mouthTop.x) * t, mouthTop.y + (backTop.y - mouthTop.y) * t - rise);
      ctx.moveTo(mouthBottom.x + (backBottom.x - mouthBottom.x) * t, mouthBottom.y + (backBottom.y - mouthBottom.y) * t);
      ctx.lineTo(mouthBottom.x + (backBottom.x - mouthBottom.x) * t, mouthBottom.y + (backBottom.y - mouthBottom.y) * t - rise);
      ctx.stroke();
    }
    // The back of the net.
    ctx.beginPath();
    ctx.moveTo(backTop.x, backTop.y - rise);
    ctx.lineTo(backBottom.x, backBottom.y - rise);
    ctx.lineTo(backBottom.x, backBottom.y);
    ctx.lineTo(backTop.x, backTop.y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(226,240,255,0.10)';
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // The shadow the goal casts on the grass.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.moveTo(mouthTop.x, mouthTop.y);
    ctx.lineTo(backTop.x, backTop.y);
    ctx.lineTo(backBottom.x, backBottom.y);
    ctx.lineTo(mouthBottom.x, mouthBottom.y);
    ctx.closePath();
    ctx.fill();

    // The posts and the bar, drawn last so they sit in front of the net.
    ctx.strokeStyle = GROUND.post;
    ctx.lineWidth = Math.max(2.4, 0.34 * scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    // The two uprights.
    ctx.moveTo(mouthTop.x, mouthTop.y);
    ctx.lineTo(mouthTop.x, mouthTop.y - rise);
    ctx.moveTo(mouthBottom.x, mouthBottom.y);
    ctx.lineTo(mouthBottom.x, mouthBottom.y - rise);
    // The bar across the front.
    ctx.moveTo(mouthTop.x, mouthTop.y - rise);
    ctx.lineTo(mouthBottom.x, mouthBottom.y - rise);
    // The bar's supports going back.
    ctx.moveTo(mouthTop.x, mouthTop.y - rise);
    ctx.lineTo(backTop.x, backTop.y - rise);
    ctx.moveTo(mouthBottom.x, mouthBottom.y - rise);
    ctx.lineTo(backBottom.x, backBottom.y - rise);
    ctx.stroke();
  }
}

/** The shadow under the ball, which grows as the ball rises. */
function drawBallShadow(ctx, ball, width, height) {
  const { scale } = layoutFor(width, height);
  const p = project(ball.x, ball.y, scale, width, height);
  const spread = 1 + ball.z * 0.05;
  ctx.fillStyle = `rgba(0,0,0,${clamp(0.38 - ball.z * 0.012, 0.08, 0.38)})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, BALL_SHADOW_R * scale * spread, BALL_SHADOW_R * scale * spread * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
}

const BALL_SHADOW_R = 0.72;

/** The players: a shirt, a number, a head, and a ring under the one the human plays. */
/**
 * Where the human is aiming: a dotted arrow from the controlled player towards the point
 * the mouse is over, so the shot can be shaped before it is taken.
 */
function drawAim(ctx, state, width, height, aim) {
  // During a shootout the arrow comes from the taker, who is the player the game is about.
  const p = state.shootout && state.shootout.taker ? state.shootout.taker : state.controlled;
  if (!p || !aim) return;
  const { scale } = layoutFor(width, height);
  const from = project(p.x, p.y, scale, width, height);
  const to = project(aim.x, aim.y, scale, width, height);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  // Too short to mean anything: the arrow would be a dot on the player's own shirt.
  if (len < 26) return;

  const ux = dx / len;
  const uy = dy / len;
  const tail = Math.min(len - 10, 120);
  const headX = from.x + ux * tail;
  const headY = from.y + uy * tail;

  ctx.save();
  ctx.strokeStyle = 'rgba(255,225,90,0.55)';
  ctx.lineWidth = Math.max(1.4, 0.13 * scale);
  ctx.setLineDash([6, 7]);
  ctx.beginPath();
  ctx.moveTo(from.x + ux * 12, from.y + uy * 12);
  ctx.lineTo(headX, headY);
  ctx.stroke();
  ctx.setLineDash([]);

  // The head of the arrow.
  const wing = Math.max(4, 0.32 * scale);
  ctx.fillStyle = 'rgba(255,225,90,0.75)';
  ctx.beginPath();
  ctx.moveTo(headX + ux * wing * 1.4, headY + uy * wing * 1.4);
  ctx.lineTo(headX - uy * wing - ux * wing * 0.5, headY + ux * wing - uy * wing * 0.5);
  ctx.lineTo(headX + uy * wing - ux * wing * 0.5, headY - ux * wing - uy * wing * 0.5);
  ctx.closePath();
  ctx.fill();

  // A ring where the shot is being aimed.
  ctx.strokeStyle = 'rgba(255,225,90,0.45)';
  ctx.lineWidth = Math.max(1.2, 0.1 * scale);
  ctx.beginPath();
  ctx.arc(to.x, to.y, Math.max(4, 0.5 * scale), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * How hard the shot is: an arc that fills up around the controlled player while the shoot
 * key is held, so the power of a shot is visible before the ball is struck.
 */
function drawPowerArc(ctx, state, width, height, charge) {
  if (!charge) return;
  const p = state.controlled;
  if (!p) return;
  const { scale } = layoutFor(width, height);
  const c = project(p.x, p.y, scale, width, height);
  const r = PLAYER.radius * scale * 1.7;
  const level = Math.max(0, Math.min(1, charge));

  ctx.save();
  // The empty track the arc fills.
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = Math.max(2, 0.18 * scale);
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, -Math.PI / 2, Math.PI * 1.5);
  ctx.stroke();

  // The fill: green for a soft shot, red for a rocket.
  const hot = level > 0.66;
  ctx.strokeStyle = hot ? '#ff5a4b' : level > 0.33 ? '#ffb03a' : '#7fe08a';
  ctx.lineWidth = Math.max(2, 0.18 * scale);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, -Math.PI / 2, -Math.PI / 2 + level * Math.PI * 2);
  ctx.stroke();

  // The word, so the number of the shot's power is not only a colour.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.max(9, Math.round(0.55 * scale))}px "Arial Narrow", Arial, sans-serif`;
  ctx.fillStyle = hot ? '#ffd9d4' : '#eaf2fb';
  ctx.fillText(`${Math.round(level * 100)}%`, c.x, c.y - r - 9);
  ctx.restore();
}

function drawPlayers(ctx, state, width, height, time) {
  // The far side of the pitch first, then the near side, so the depth reads.
  const order = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of order) {
    drawPlayer(ctx, state, p, width, height, time);
  }
}

function drawPlayer(ctx, state, p, width, height, time) {
  const { scale } = layoutFor(width, height);
  const club = clubOf(state, p.team);
  const kit = p.role === 'keeper' ? club.keeperKit : club.kit;
  const c = project(p.x, p.y, scale, width, height);
  const r = PLAYER.radius * scale;

  // The shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + r * 0.55, r * 0.85, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // The ring under the player the human is controlling.
  if (p === state.controlled) {
    ctx.strokeStyle = 'rgba(255,225,90,0.95)';
    ctx.lineWidth = Math.max(1.8, 0.2 * scale);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + r * 0.55, r * 1.3, r * 0.64, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // The legs, in the club's socks, walking with the player.
  const stride = p.speed > 0.5 ? Math.sin(time * 9 + p.index * 1.7) * 0.3 : 0;
  ctx.strokeStyle = kit.socks;
  ctx.lineWidth = Math.max(2, r * 0.38);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c.x - r * 0.3, c.y + r * 0.1);
  ctx.lineTo(c.x - r * 0.3 + stride * r, c.y + r * 0.95);
  ctx.moveTo(c.x + r * 0.3, c.y + r * 0.1);
  ctx.lineTo(c.x + r * 0.3 - stride * r, c.y + r * 0.95);
  ctx.stroke();

  // The shorts.
  ctx.fillStyle = kit.shorts;
  ctx.fillRect(c.x - r * 0.52, c.y - r * 0.3, r * 1.04, r * 0.5);

  // The shirt.
  const shirt = ctx.createLinearGradient(c.x, c.y - r * 1.7, c.x, c.y + r * 0.2);
  shirt.addColorStop(0, kit.shirt);
  shirt.addColorStop(1, kit.trim);
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y - r * 0.72, r * 0.68, r * 0.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // The trim band on the shirt.
  ctx.strokeStyle = kit.trim;
  ctx.lineWidth = Math.max(1.4, r * 0.2);
  ctx.beginPath();
  ctx.moveTo(c.x - r * 0.52, c.y - r * 0.26);
  ctx.lineTo(c.x + r * 0.52, c.y - r * 0.26);
  ctx.stroke();

  // The number on the back.
  ctx.fillStyle = kit.number;
  ctx.font = `700 ${Math.max(8, Math.round(r * 0.78))}px "Arial Narrow", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), c.x, c.y - r * 0.74);

  // The head, looking the way the player is running.
  const headX = c.x + Math.sin((p.facing * Math.PI) / 180) * r * 0.3;
  const headY = c.y - r * 1.66;
  ctx.fillStyle = '#e8b98d';
  ctx.beginPath();
  ctx.arc(headX, headY, r * 0.44, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(30,22,18,0.9)';
  ctx.beginPath();
  ctx.arc(headX, headY - r * 0.16, r * 0.44, Math.PI, Math.PI * 2);
  ctx.fill();

  // The keeper's gloves: a pair of bright hands.
  if (p.role === 'keeper') {
    ctx.fillStyle = '#f2f4ff';
    ctx.beginPath();
    ctx.arc(c.x - r * 0.78, c.y - r * 0.72, r * 0.25, 0, Math.PI * 2);
    ctx.arc(c.x + r * 0.78, c.y - r * 0.72, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The ball: a white sphere with a pattern, lifted off the ground when it rises. */
function drawBall(ctx, ball, width, height) {
  const { scale } = layoutFor(width, height);
  const ground = project(ball.x, ball.y, scale, width, height);
  const r = 0.72 * scale;
  const lift = ball.z * scale * 0.9;
  const c = { x: ground.x, y: ground.y - lift };

  // The trail it leaves at speed.
  if (ballSpeed(ball) > 12 && ball.trail.length > 3) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = r * 0.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < ball.trail.length - 1; i += 1) {
      const t = ball.trail[i];
      const p = project(t.x, t.y, scale, width, height);
      const y = p.y - t.z * scale * 0.9;
      if (i === 0) ctx.moveTo(p.x, y);
      else ctx.lineTo(p.x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // The ball itself. Under the floodlights the ball is the brightest thing on the pitch,
  // so it keeps its brightness as the evening comes on: a ball that could not be seen is
  // a ball the player cannot follow.
  const grad = ctx.createRadialGradient(c.x - r * 0.35, c.y - r * 0.4, r * 0.1, c.x, c.y, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.6, '#f2f6fb');
  grad.addColorStop(1, '#b6c1cf');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.fill();

  // The panels, turning with the ball's spin.
  ctx.save();
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = 'rgba(24,30,42,0.55)';
  ctx.lineWidth = Math.max(1, r * 0.15);
  const spin = ball.spin;
  for (let i = 0; i < 3; i += 1) {
    const ox = ((spin * (i % 2 === 0 ? 1 : -1) + i * 2) % (r * 2)) - r;
    ctx.beginPath();
    ctx.arc(c.x + ox * 0.55, c.y, r * 0.64, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(20,26,36,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.stroke();
}

/** The scoreboard across the top: the score, the clock, the two clubs and the bars. */
function drawHud(ctx, state, width, height, time) {
  const h = VIEW.hudHeight;
  const panel = ctx.createLinearGradient(0, 0, 0, h);
  panel.addColorStop(0, 'rgba(5,12,21,0.97)');
  panel.addColorStop(1, 'rgba(8,20,34,0.88)');
  ctx.fillStyle = panel;
  ctx.fillRect(0, 0, width, h);
  ctx.strokeStyle = 'rgba(120,180,220,0.30)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h - 0.5);
  ctx.lineTo(width, h - 0.5);
  ctx.stroke();

  const home = clubOf(state, 'home');
  const away = clubOf(state, 'away');
  const cx = width / 2;

  // The score in the middle, in big numbers.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f2f7fc';
  ctx.font = '700 42px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(`${state.score.home}  -  ${state.score.away}`, cx, 44);

  // The clock under the score. A penalty shootout is not on the clock: it says so.
  const minutes = Math.floor(state.clock / 60);
  const seconds = Math.floor(state.clock % 60);
  const clockText = `${minutes}:${String(seconds).padStart(2, '0')}`;
  ctx.fillStyle = state.clock <= 30 ? '#ff8a8a' : '#8fd4ff';
  ctx.font = '600 17px "Arial Narrow", Arial, sans-serif';
  const halfText = state.phase === 'shootout'
    ? 'PENALTIES'
    : state.half === 1 ? '1ST HALF' : '2ND HALF';
  ctx.fillText(state.phase === 'shootout' ? halfText : `${clockText}  ${halfText}`, cx, 68);

  // The time of the evening, beside the clock: the match is played at dusk and the light
  // goes as the clock runs down.
  const light = lightOf(state);
  if (state.phase !== 'shootout' && light > 0.12) {
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,214,140,0.85)';
    ctx.font = '600 12px "Arial Narrow", Arial, sans-serif';
    ctx.fillText(light > 0.72 ? 'NIGHTFALL' : 'DUSK', 20, h - 12);
    ctx.textAlign = 'center';
  }

  // The two clubs, either side.
  drawClubPlate(ctx, home, 20, 18, home.kit.shirt, home.kit.trim, state.humanTeam === 'home', 'left');
  drawClubPlate(ctx, away, width - 20, 18, away.kit.shirt, away.kit.trim, state.humanTeam === 'away', 'right');

  // The possession bar across the bottom of the panel.
  drawPossessionBar(ctx, state, width, h - 8);
}

/** One club's plate: its colour, its name and whether the human plays for it. */
function drawClubPlate(ctx, club, x, y, shirt, trim, isHuman, side) {
  const w = 236;
  const bx = side === 'left' ? x : x - w;
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fillRect(bx, y, w, 44);
  ctx.fillStyle = trim;
  ctx.fillRect(side === 'left' ? bx : bx + w - 7, y, 7, 44);

  ctx.textAlign = side === 'left' ? 'left' : 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#eaf2fb';
  ctx.font = '700 20px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(club.name, side === 'left' ? bx + 16 : bx + w - 58, y + 16);

  ctx.fillStyle = isHuman ? '#ffd85e' : '#8fa6bd';
  ctx.font = '600 12px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(isHuman ? 'YOU' : 'CPU', side === 'left' ? bx + 16 : bx + w - 58, y + 33);

  // The shirt colour, as a swatch.
  const sx = side === 'left' ? bx + w - 40 : bx + 16;
  ctx.fillStyle = shirt;
  ctx.fillRect(sx, y + 12, 24, 20);
  ctx.strokeStyle = trim;
  ctx.lineWidth = 2;
  ctx.strokeRect(sx, y + 12, 24, 20);
}

/** The possession bar: how much of the match each side has had the ball. */
function drawPossessionBar(ctx, state, width, y) {
  const total = state.possessionTime.home + state.possessionTime.away;
  const homeShare = total > 0 ? state.possessionTime.home / total : 0.5;
  const barW = width - 40;
  const x = 20;
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(x, y, barW, 4);
  ctx.fillStyle = MATCH.home.kit.trim;
  ctx.fillRect(x, y, barW * homeShare, 4);
  ctx.fillStyle = MATCH.away.kit.trim;
  ctx.fillRect(x + barW * homeShare, y, barW * (1 - homeShare), 4);
}

/** The banner: the goal, the whistle, the half-time card. */
function drawBanner(ctx, state, width, height, time) {
  const banner = state.banner;
  if (!banner) return;
  const alpha = Math.min(1, banner.timer * 2.5);
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  const y = height * 0.44;
  const big = banner.big ? 1 : 0.74;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const boxW = Math.min(width * 0.78, 620);
  const boxH = banner.big ? 108 : 68;
  ctx.fillStyle = 'rgba(5,12,22,0.88)';
  ctx.fillRect((width - boxW) / 2, y - boxH / 2, boxW, boxH);
  ctx.strokeStyle = 'rgba(130,200,240,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect((width - boxW) / 2, y - boxH / 2, boxW, boxH);

  ctx.fillStyle = banner.big ? '#ffd85e' : '#eaf4ff';
  ctx.font = `800 ${Math.round(50 * big)}px "Arial Narrow", Arial, sans-serif`;
  ctx.fillText(banner.text, width / 2, y - (banner.big ? 18 : 12));

  if (banner.sub) {
    ctx.fillStyle = '#9fc3dd';
    ctx.font = `500 ${Math.round(21 * big)}px "Arial Narrow", Arial, sans-serif`;
    ctx.fillText(banner.sub, width / 2, y + (banner.big ? 22 : 15));
  }
  ctx.restore();
}

/** The panel on the right of the screen: the player's stamina and the statistics. */
export function drawSidePanel(ctx, state, width, height, controlsVisible, charge = 0) {
  if (!controlsVisible) return;
  // During a shootout the panel follows the taker: the player taking the penalty is the
  // player the game is about.
  const p = state.shootout && state.shootout.taker ? state.shootout.taker : state.controlled;
  if (!p) return;
  const club = clubOf(state, p.team);
  const w = PANEL.width;
  const x = width - w - PANEL.margin;
  const y = VIEW.hudHeight + 12;
  const h = 100;

  ctx.fillStyle = 'rgba(6,14,24,0.80)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(120,180,220,0.30)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#eaf2fb';
  ctx.font = '700 15px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(`${p.num}  ${p.name}`, x + 12, y + 20);

  ctx.fillStyle = '#8fa6bd';
  ctx.font = '500 12px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(`${club.name} · ${p.role}`, x + 12, y + 40);

  // The stamina bar.
  const bx = x + 12;
  const by = y + 58;
  const bw = w - 24;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(bx, by, bw, 8);
  const low = p.stamina < 0.16;
  ctx.fillStyle = low ? '#e04b4b' : p.stamina < 0.4 ? '#e0a63b' : '#37c07a';
  ctx.fillRect(bx, by, bw * p.stamina, 8);
  ctx.fillStyle = '#8fa6bd';
  ctx.font = '500 11px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('STAMINA', bx, by + 21);

  // The match's numbers.
  ctx.fillStyle = '#8fa6bd';
  ctx.fillText(`SHOTS  ${state.shots.home} - ${state.shots.away}`, bx, by + 42);
}

/** The controls, shown on the title screen. */
export function drawControls(ctx, width, height, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const lines = [
    'W A S D  /  ARROW KEYS     move',
    'SHIFT                      sprint',
    'MOUSE                      aim the shot and the pass',
    'SPACE                      shoot (hold to power up)',
    'J                          pass',
    'K                          clear the ball',
    'TAB                        switch player',
    'P                          pause',
  ];
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '500 15px "Arial Narrow", Arial, sans-serif';
  const x = 34;
  let y = height - 24 - lines.length * 21;
  for (const line of lines) {
    ctx.fillStyle = 'rgba(6,14,24,0.72)';
    ctx.fillRect(x - 10, y - 10, 430, 21);
    ctx.fillStyle = '#cfe3f4';
    ctx.fillText(line, x, y);
    y += 21;
  }
  ctx.restore();
}
