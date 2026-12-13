/**
 * Chip Sports: live games that play out over the whole airing.
 *
 * - Hoop Bears Live: an eight-minute basketball game between two teams (new
 *   matchup every airing), with a scoreboard, four quarters and a game clock,
 *   halftime, and a final score.
 * - Snail Sprint League: ten heats of four snails, with league points and the
 *   standings shown after every heat.
 *
 * Every shot and every race is decided by the airing's number, so the whole
 * game is the same for everyone watching and the score only ever goes up.
 */
import type { Show } from './tvChannel';
import { INK, caption, circle, fitText, hash, label } from './tvDraw';

interface Team {
  name: string;
  jersey: string;
  fur: string;
}

export const TEAMS: Team[] = [
  { name: 'Bears', jersey: '#3f8fd6', fur: '#8a5a3a' },
  { name: 'Foxes', jersey: '#ff9f3a', fur: '#e0703a' },
  { name: 'Badgers', jersey: '#e8414b', fur: '#6b6b7a' },
  { name: 'Bunnies', jersey: '#ff7aa8', fur: '#f5f0e6' },
  { name: 'Frogs', jersey: '#2fae64', fur: '#5fd38d' },
  { name: 'Owls', jersey: '#7b4bd1', fur: '#a07a5a' },
];

const PREGAME = 20;
const QUARTER = 105;
const HALFTIME = 20;
const POSSESSION = 3;

export function matchup(episode: number): [Team, Team] {
  const home = Math.floor(hash(episode * 3) * TEAMS.length);
  const away = (home + 1 + Math.floor(hash(episode * 5) * (TEAMS.length - 1))) % TEAMS.length;
  return [TEAMS[home]!, TEAMS[away]!];
}

/** Points scored on a possession (0 for a miss). */
export function possessionPoints(episode: number, i: number): number {
  const r = hash(episode * 1009 + i * 17);
  return r < 0.42 ? 0 : r < 0.85 ? 2 : 3;
}

/** Where the game is at \`t\` seconds into the airing. */
export function gameState(episode: number, t: number) {
  // Quarters 1-2, halftime, quarters 3-4, then the final.
  const inGame = (s: number) => {
    if (s < PREGAME) return null;
    s -= PREGAME;
    if (s < QUARTER * 2) return s;
    s -= QUARTER * 2;
    if (s < HALFTIME) return -1;
    s -= HALFTIME;
    return s < QUARTER * 2 ? QUARTER * 2 + s : Infinity;
  };
  const g = inGame(t);
  const played = g === null ? 0 : g === -1 ? QUARTER * 2 : Math.min(g, QUARTER * 4);
  // Possessions finished so far (a shot lands 75% of the way through its possession).
  const done = Math.floor(played / POSSESSION - 0.75) + 1;
  const score: [number, number] = [0, 0];
  for (let i = 0; i < Math.max(0, done); i++)
    score[i % 2 === 0 ? 0 : 1] += possessionPoints(episode, i);
  const quarter = Math.min(4, Math.floor(played / QUARTER) + 1);
  const clock = 12 * 60 * (1 - (played - (quarter - 1) * QUARTER) / QUARTER);
  return {
    stage: g === null ? 'pregame' : g === -1 ? 'halftime' : g === Infinity ? 'final' : 'live',
    score,
    quarter,
    clock: Math.max(0, clock),
    possession: Math.floor(played / POSSESSION),
    p: (played % POSSESSION) / POSSESSION,
  } as const;
}

const CALLS = [
  'What a pass!',
  'Fast break!',
  'Off the glass!',
  'Nothing but net!',
  'From downtown!',
];

function bear(c: CanvasRenderingContext2D, x: number, y: number, team: Team, jump: number): void {
  c.fillStyle = team.jersey;
  c.beginPath();
  c.roundRect(x - 26, y + 12 - jump, 52, 56, 8);
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = INK;
  c.stroke();
  for (const side of [-1, 1]) circle(c, x + side * 18, y - 22 - jump, 8, team.fur);
  circle(c, x, y - 6 - jump, 24, team.fur);
  circle(c, x, y - jump, 8, '#f0d9b5');
  for (const side of [-1, 1]) circle(c, x + side * 8, y - 11 - jump, 3, INK);
}

export const HOOP_BEARS: Show = {
  title: 'Hoop Bears Live',
  audio: 'sports',
  color: '#ff9f3a',
  seconds: PREGAME + QUARTER * 4 + HALFTIME + 20,
  subtitle: (episode) => {
    const [a, b] = matchup(episode);
    return `${a.name} vs ${b.name}`;
  },
  draw(c, w, h, t, episode) {
    const teams = matchup(episode);
    const g = gameState(episode, t);
    // The court and the crowd
    c.fillStyle = '#d99a5b';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#c4884c';
    for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 3, h);
    c.fillStyle = '#4b3a6e';
    c.fillRect(0, 0, w, h * 0.36);
    for (let i = 0; i < 26; i++) {
      const hop = g.stage === 'live' && g.p > 0.75 ? Math.abs(Math.sin(t * 8 + i)) * 4 : 0;
      circle(
        c,
        8 + i * 15,
        h * 0.32 - hop,
        5,
        ['#ffd84d', '#ff7aa8', '#9fd8ff', '#ffffff'][i % 4]!,
      );
    }
    const board = (text: string, sub: string) => {
      c.fillStyle = 'rgba(42, 24, 56, 0.85)';
      c.beginPath();
      c.roundRect(w * 0.12, h * 0.38, w * 0.76, h * 0.42, 14);
      c.fill();
      label(c, text, w / 2, h * 0.5, 22);
      label(c, sub, w / 2, h * 0.66, 17);
    };
    const [home, away] = teams;
    if (g.stage === 'live') {
      // Each possession: one team shoots at the hoop on its side.
      const team = g.possession % 2;
      const pts = possessionPoints(episode, g.possession);
      const dir = team === 0 ? 1 : -1;
      const hx = w / 2 + dir * w * 0.36;
      const hy = h * 0.42;
      c.fillStyle = '#ffffff';
      c.fillRect(hx + dir * 12 - 4, hy - 46, 8, 60);
      c.strokeStyle = '#e8414b';
      c.lineWidth = 4;
      c.beginPath();
      c.ellipse(hx, hy, 18, 6, 0, 0, Math.PI * 2);
      c.stroke();
      const bx = w / 2 - dir * (pts === 3 ? w * 0.12 : w * 0.0);
      const p = g.p;
      const jump = p < 0.2 ? Math.sin((p / 0.2) * Math.PI) * 10 : 0;
      bear(c, bx, h * 0.62, teams[team]!, jump);
      bear(c, bx + dir * 60, h * 0.66, teams[1 - team]!, 0);
      const tx = pts ? hx : hx + dir * 24;
      const x = bx + (tx - bx) * Math.min(1, p * 1.4);
      const y =
        p < 0.72
          ? h * 0.55 + (hy - h * 0.55) * (p / 0.72) - Math.sin((p / 0.72) * Math.PI) * 70
          : hy + (p - 0.72) * 260;
      circle(c, x, y, 9, '#ff8a3d');
      if (p > 0.75)
        caption(
          c,
          w,
          pts === 3
            ? `${teams[team]!.name}: THREE!`
            : pts
              ? CALLS[g.possession % CALLS.length]!
              : 'Off the rim!',
          h - 22,
          18,
        );
    } else if (g.stage === 'pregame') board(`${home.name} vs ${away.name}`, 'Tip-off in a moment!');
    else if (g.stage === 'halftime')
      board('HALFTIME', `${home.name} ${g.score[0]} · ${away.name} ${g.score[1]}`);
    else {
      const [a, b] = g.score;
      board(
        `FINAL: ${home.name} ${a}, ${away.name} ${b}`,
        a === b ? 'A tie! Snacks for everyone.' : `${(a > b ? home : away).name} win!`,
      );
    }
    // Scoreboard
    c.fillStyle = INK;
    c.fillRect(0, 0, w, 34);
    c.fillStyle = home.jersey;
    c.fillRect(0, 0, 120, 34);
    c.fillStyle = away.jersey;
    c.fillRect(w - 120, 0, 120, 34);
    fitText(c, `${home.name.toUpperCase()} ${g.score[0]}`, 8, 17, 108, 17, '#ffffff');
    fitText(c, `${g.score[1]} ${away.name.toUpperCase()}`, w - 8, 17, 108, 17, '#ffffff', 'right');
    const m = Math.floor(g.clock / 60);
    const s = String(Math.floor(g.clock % 60)).padStart(2, '0');
    const status =
      g.stage === 'pregame'
        ? 'PREGAME'
        : g.stage === 'halftime'
          ? 'HALF'
          : g.stage === 'final'
            ? 'FINAL'
            : `Q${g.quarter} ${m}:${s}`;
    fitText(c, status, w / 2, 17, 130, 16, '#ffd84d', 'center');
  },
};

const SNAILS = [
  { name: 'Turbo', color: '#ff7aa8' },
  { name: 'Shelly', color: '#ffd84d' },
  { name: 'Slick', color: '#9fd8ff' },
  { name: 'Gooey', color: '#ff9f3a' },
];
const HEAT = 30;
const RACE = 21;
const POINTS = [4, 3, 2, 1];

/** A heat's finishing order (snail indexes, winner first) and each snail's pace. */
export function heat(episode: number, n: number): { order: number[]; pace: number[] } {
  const pace = SNAILS.map((_, i) => 0.86 + hash(episode * 97 + n * 4 + i) * 0.24);
  const order = SNAILS.map((_, i) => i).sort((a, b) => pace[b]! - pace[a]!);
  return { order, pace };
}

export const SNAIL_SPRINT: Show = {
  title: 'Snail Sprint League',
  audio: 'sports',
  color: '#5fd38d',
  seconds: HEAT * 10,
  subtitle: () => '10 heats · LIVE',
  draw(c, w, h, t, episode) {
    const n = Math.min(9, Math.floor(t / HEAT));
    const rt = t - n * HEAT;
    const { order, pace } = heat(episode, n);
    // League points from the heats already run (this one counts once it's over)
    const points = SNAILS.map(() => 0);
    for (let k = 0; k < n + (rt >= RACE ? 1 : 0); k++)
      heat(episode, k).order.forEach((s, place) => (points[s]! += POINTS[place]!));
    if (rt >= RACE) {
      // Standings between heats
      c.fillStyle = '#2f7a4a';
      c.fillRect(0, 0, w, h);
      label(c, n === 9 ? 'FINAL STANDINGS' : `STANDINGS AFTER HEAT ${n + 1}`, w / 2, 22, 18);
      const ranked = SNAILS.map((s, i) => ({ ...s, pts: points[i]! })).sort(
        (a, b) => b.pts - a.pts,
      );
      ranked.forEach((s, i) => {
        const y = 56 + i * 36;
        c.fillStyle = i === 0 ? '#ffd84d' : '#ffffff';
        c.beginPath();
        c.roundRect(40, y - 14, w - 80, 30, 8);
        c.fill();
        circle(c, 62, y + 1, 9, s.color);
        fitText(c, `${i + 1}. ${s.name}`, 80, y + 1, 180, 17, INK);
        fitText(c, `${s.pts} pts`, w - 52, y + 1, 90, 17, INK, 'right');
      });
      if (n === 9) caption(c, w, `${ranked[0]!.name} wins the league!`, h - 20, 17);
      return;
    }
    // The race
    c.fillStyle = '#7b4bd1';
    c.fillRect(0, 0, w, h * 0.3);
    for (let i = 0; i < 24; i++) {
      const hop = Math.abs(Math.sin(t * 6 + i)) * 4;
      circle(
        c,
        10 + i * 16,
        h * 0.22 - hop,
        6,
        ['#ffd84d', '#ff7aa8', '#9fd8ff', '#ffffff'][i % 4]!,
      );
    }
    const lane = (h * 0.7) / 4;
    for (let i = 0; i < 4; i++) {
      c.fillStyle = i % 2 ? '#4cbf73' : '#5fd38d';
      c.fillRect(0, h * 0.3 + i * lane, w, lane);
    }
    const finish = w - 40;
    for (let y = 0; y < h * 0.7; y += 10) {
      c.fillStyle = Math.floor(y / 10) % 2 ? '#ffffff' : INK;
      c.fillRect(finish, h * 0.3 + y, 8, 10);
    }
    const go = Math.max(0, rt - 2);
    for (let i = 0; i < 4; i++) {
      // Pace decides the order; the wobble just makes it look close.
      const p = Math.min(
        1,
        (go / 17) * pace[i]! + Math.sin(go * (1.5 + i)) * 0.008 * (go > 0 ? 1 : 0),
      );
      const x = 20 + p * (finish - 60);
      const y = h * 0.3 + i * lane + lane * 0.6;
      c.fillStyle = '#c9f0a0';
      c.beginPath();
      c.ellipse(x, y + 4, 22, 7, 0, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = INK;
      c.stroke();
      circle(c, x - 2, y - 6, 12, SNAILS[i]!.color);
      c.beginPath();
      c.arc(x - 2, y - 6, 6, 0, Math.PI * 1.5);
      c.stroke();
      c.beginPath();
      c.moveTo(x + 16, y);
      c.lineTo(x + 22, y - 12);
      c.stroke();
      circle(c, x + 22, y - 13, 2.5, INK);
      label(c, SNAILS[i]!.name, 34, y - 16, 11, 'left');
    }
    const winner = order[0]!;
    const finished = (go / 17) * pace[winner]! >= 1;
    if (rt < 2) caption(c, w, `Heat ${n + 1} of 10: on your marks!`, 22, 17);
    else if (finished)
      caption(c, w, `${SNAILS[winner]!.name} wins heat ${n + 1} by a slime!`, 22, 17);
    else label(c, `HEAT ${n + 1}`, w / 2, 18, 16);
  },
};
