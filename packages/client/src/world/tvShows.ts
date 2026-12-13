/**
 * What's on TV: five channels of cartoon programming, all drawn in code on a
 * canvas. Each channel runs its shows in a loop (see tvChannel.ts).
 *
 * 1. CC Toons: Critter Chef, Space Bunnies
 * 2. Chip News 24: the news with a raccoon anchor, and the weather
 * 3. Chip Sports: a snail race, and bears shooting hoops
 * 4. Nature Nook: a fish tank, and a sunset over the hills
 * 5. CC Tunes: a radio equalizer, and a disco
 * 6. Fun Zone: a stand-up frog, and the lucky lotto draw
 */
import { FONT } from '../style/toon';
import type { Channel, Show } from './tvChannel';

const INK = '#2a1838';

const HEADLINES = [
  'BAR NOW OPEN: hold F to sip, responsibly',
  'Local cat wins three hands in a row, refuses to explain',
  'Roulette wheel still round, experts confirm',
  'Slot machine says "777", crowd says "ooh"',
  'Weather: 100% chance of chips',
];

function circle(c: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = '#2a1838';
  c.stroke();
}

function bunnyHead(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fur: string,
): void {
  for (const side of [-1, 1]) {
    c.beginPath();
    c.ellipse(x + side * r * 0.45, y - r * 1.2, r * 0.25, r * 0.7, side * 0.15, 0, Math.PI * 2);
    c.fillStyle = fur;
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = '#2a1838';
    c.stroke();
  }
  circle(c, x, y, r, fur);
  for (const side of [-1, 1]) circle(c, x + side * r * 0.38, y - r * 0.1, r * 0.13, '#2a1838');
  circle(c, x, y + r * 0.25, r * 0.12, '#ff6f9a');
}

function caption(c: CanvasRenderingContext2D, w: number, text: string): void {
  c.font = `900 20px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 6;
  c.strokeStyle = '#2a1838';
  c.strokeText(text, w / 2, 26);
  c.fillStyle = '#ffffff';
  c.fillText(text, w / 2, 26);
}

function label(c: CanvasRenderingContext2D, text: string, x: number, y: number, size = 16): void {
  c.font = `900 ${size}px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 4;
  c.strokeStyle = INK;
  c.strokeText(text, x, y);
  c.fillStyle = '#ffffff';
  c.fillText(text, x, y);
}

/** A cheap repeatable "random" number in [0, 1) from an integer. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const CRITTER_CHEF: Show = {
  title: 'Critter Chef',
  color: '#ff9f3a',
  draw(c, w, h, t) {
    // Kitchen tiles
    for (let y = 0; y < h; y += 24)
      for (let x = 0; x < w; x += 24) {
        c.fillStyle = (x + y) % 48 === 0 ? '#fff3e0' : '#ffd9b0';
        c.fillRect(x, y, 24, 24);
      }
    c.fillStyle = '#9a5530';
    c.fillRect(0, h * 0.72, w, h * 0.28);
    // The chef, bobbing along
    const bob = Math.sin(t * 4) * 4;
    bunnyHead(c, w * 0.3, h * 0.45 + bob, 34, '#f5f0e6');
    c.fillStyle = '#ffffff';
    c.fillRect(w * 0.3 - 26, h * 0.45 + bob - 92, 52, 40);
    circle(c, w * 0.3, h * 0.45 + bob - 96, 26, '#ffffff');
    // Pot, bubbles, steam
    c.fillStyle = '#5b5b6e';
    c.beginPath();
    c.roundRect(w * 0.52, h * 0.52, 120, 60, 10);
    c.fill();
    c.stroke();
    for (let i = 0; i < 4; i++) {
      const p = (t * 0.8 + i * 0.25) % 1;
      c.globalAlpha = 1 - p;
      circle(c, w * 0.56 + i * 26, h * 0.5 - p * 60, 8 + p * 10, '#ffffff');
    }
    c.globalAlpha = 1;
    // Vegetables arcing into the pot
    const veg = ['#ff8a3d', '#e8414b', '#5fd38d'];
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.6 + i / 3) % 1;
      const x = w * 0.36 + p * (w * 0.3);
      const y = h * 0.4 - Math.sin(p * Math.PI) * 70;
      circle(c, x, y, 9, veg[i]!);
    }
    if (Math.floor(t / 3) % 3 === 1) caption(c, w, 'Mmm! A pinch of carrot!');
  },
};

const SPACE_BUNNIES: Show = {
  title: 'Space Bunnies',
  color: '#7b4bd1',
  draw(c, w, h, t) {
    c.fillStyle = '#140b2e';
    c.fillRect(0, 0, w, h);
    // Scrolling stars (fixed pattern, so no randomness per frame)
    c.fillStyle = '#fff8c0';
    for (let i = 0; i < 50; i++) {
      const x = (((i * 97) % w) - t * (20 + (i % 3) * 25)) % w;
      c.fillRect(x < 0 ? x + w : x, (i * 53) % h, 2, 2);
    }
    // A ringed planet drifting by
    const px = w - ((t * 18) % (w + 160)) + 80;
    circle(c, px, h * 0.3, 34, '#ff7aa8');
    c.beginPath();
    c.ellipse(px, h * 0.3, 58, 12, -0.3, 0, Math.PI * 2);
    c.strokeStyle = '#ffd84d';
    c.lineWidth = 4;
    c.stroke();
    // The rocket, with a bunny in the window
    const rx = w * 0.32 + Math.sin(t * 0.7) * 30;
    const ry = h * 0.6 + Math.sin(t * 2.1) * 10;
    c.fillStyle = '#ff9f3a';
    c.beginPath();
    c.moveTo(rx - 60 - Math.random() * 14, ry);
    c.lineTo(rx - 40, ry - 10);
    c.lineTo(rx - 40, ry + 10);
    c.fill();
    c.fillStyle = '#e8e8f0';
    c.beginPath();
    c.ellipse(rx, ry, 48, 22, 0, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = '#2a1838';
    c.stroke();
    circle(c, rx + 14, ry - 2, 14, '#9fd8ff');
    bunnyHead(c, rx + 14, ry, 8, '#f5f0e6');
    if (Math.floor(t / 4) % 3 === 2) caption(c, w, 'To the moon! (Again!)');
  },
};

const CHIP_NEWS: Show = {
  title: 'Chip News',
  color: '#2b7fd6',
  draw(c, w, h, t) {
    c.fillStyle = '#2b7fd6';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#4b8bff';
    for (let i = 0; i < 6; i++) c.fillRect(i * 70 - ((t * 10) % 70), 0, 30, h);
    // Anchor: a raccoon in a suit
    const nod = Math.sin(t * 3) * 3;
    c.fillStyle = '#2a1838';
    c.fillRect(w * 0.38, h * 0.55, 90, 50);
    circle(c, w * 0.38 + 45, h * 0.42 + nod, 32, '#9aa0b5');
    c.fillStyle = '#2a1838';
    c.fillRect(w * 0.38 + 18, h * 0.38 + nod, 54, 14);
    for (const side of [-1, 1]) circle(c, w * 0.38 + 45 + side * 12, h * 0.4 + nod, 5, '#ffffff');
    // Desk and header
    c.fillStyle = '#ffc83d';
    c.fillRect(w * 0.2, h * 0.68, w * 0.6, 26);
    c.fillStyle = '#e8414b';
    c.fillRect(12, 12, 150, 32);
    c.fillStyle = '#ffffff';
    c.font = `900 22px ${FONT}`;
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.fillText('CHIP NEWS', 22, 29);
    // Ticker
    c.fillStyle = '#2a1838';
    c.fillRect(0, h - 30, w, 30);
    c.fillStyle = '#ffd84d';
    c.font = `900 17px ${FONT}`;
    const text = HEADLINES.join('   ★   ');
    const width = c.measureText(text).width + 60;
    c.fillText(text, w - ((t * 70) % width), h - 15);
  },
};

const WEATHER: Show = {
  title: 'Weather with Wanda',
  color: '#3fb6e8',
  draw(c, w, h, t) {
    c.fillStyle = '#8fd8ff';
    c.fillRect(0, 0, w, h);
    // The map: a lumpy green island on a blue sea
    c.fillStyle = '#3f8fd6';
    c.fillRect(w * 0.38, 0, w * 0.62, h);
    c.fillStyle = '#6fd38d';
    c.beginPath();
    c.ellipse(w * 0.68, h * 0.52, 95, 62, 0.3, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = INK;
    c.stroke();
    // Weather icons with temperatures, popping in one by one
    const icons: [number, number, 'sun' | 'cloud' | 'chip', string][] = [
      [0.58, 0.36, 'sun', '72°'],
      [0.78, 0.4, 'cloud', '64°'],
      [0.7, 0.68, 'chip', '777°'],
    ];
    icons.forEach(([ix, iy, kind, temp], i) => {
      if (t < 3 + i) return;
      const x = w * ix;
      const y = h * iy + Math.sin(t * 2 + i) * 3;
      if (kind === 'sun') {
        c.strokeStyle = '#ffb02e';
        c.lineWidth = 3;
        for (let r = 0; r < 8; r++) {
          const a = (r / 8) * Math.PI * 2 + t;
          c.beginPath();
          c.moveTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18);
          c.lineTo(x + Math.cos(a) * 26, y + Math.sin(a) * 26);
          c.stroke();
        }
        circle(c, x, y, 14, '#ffd84d');
      } else if (kind === 'cloud') {
        for (const [dx, r] of [
          [-12, 11],
          [0, 15],
          [13, 11],
        ] as const)
          circle(c, x + dx, y, r, '#ffffff');
      } else {
        circle(c, x, y, 15, '#e8414b');
        circle(c, x, y, 8, '#ffffff');
      }
      label(c, temp, x, y + 30, 15);
    });
    // Wanda the cat, pointing at the map
    const sway = Math.sin(t * 1.5) * 4;
    c.fillStyle = '#e8414b';
    c.fillRect(w * 0.12, h * 0.62, 70, h * 0.38);
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(w * 0.12 + 35 + side * 26, h * 0.36);
      c.lineTo(w * 0.12 + 35 + side * 12, h * 0.42);
      c.lineTo(w * 0.12 + 35 + side * 30, h * 0.5);
      c.closePath();
      c.fillStyle = '#ff9f3a';
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = INK;
      c.stroke();
    }
    circle(c, w * 0.12 + 35, h * 0.5, 28, '#ff9f3a');
    for (const side of [-1, 1]) circle(c, w * 0.12 + 35 + side * 10, h * 0.47, 4, INK);
    c.strokeStyle = INK;
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(w * 0.12 + 66, h * 0.7);
    c.lineTo(w * 0.36 + sway, h * 0.5 + sway);
    c.stroke();
    caption(
      c,
      w,
      Math.floor(t / 5) % 2 ? 'Tomorrow: 100% chance of chips' : 'Lucky skies all week!',
    );
  },
};

const SNAIL_SPRINT: Show = {
  title: 'Snail Sprint',
  color: '#5fd38d',
  draw(c, w, h, t) {
    const race = Math.floor(t / 10.5);
    const rt = t % 10.5;
    // Stands with a waving crowd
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
    // Four grass lanes and the finish line
    const colors = ['#ff7aa8', '#ffd84d', '#9fd8ff', '#ff9f3a'];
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
    let leader = 0;
    let best = -1;
    for (let i = 0; i < 4; i++) {
      // Each snail has its own pace this race, with little bursts.
      const pace = 0.75 + hash(race * 4 + i) * 0.3;
      const p = Math.min(1, (rt / 9) * pace + Math.sin(rt * (2 + i)) * 0.01);
      if (p > best) [best, leader] = [p, i];
      const x = 20 + p * (finish - 60);
      const y = h * 0.3 + i * lane + lane * 0.6;
      c.fillStyle = '#c9f0a0';
      c.beginPath();
      c.ellipse(x, y + 4, 22, 7, 0, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = INK;
      c.stroke();
      circle(c, x - 2, y - 6, 12, colors[i]!);
      c.beginPath();
      c.arc(x - 2, y - 6, 6, 0, Math.PI * 1.5);
      c.stroke();
      c.beginPath();
      c.moveTo(x + 16, y);
      c.lineTo(x + 22, y - 12);
      c.stroke();
      circle(c, x + 22, y - 13, 2.5, INK);
    }
    if (best >= 1) caption(c, w, `Snail #${leader + 1} wins by a slime!`);
    else label(c, `RACE ${(race % 99) + 1}`, w / 2, 16);
  },
};

const HOOP_BEARS: Show = {
  title: 'Hoop Bears',
  color: '#ff9f3a',
  draw(c, w, h, t) {
    // Court
    c.fillStyle = '#d99a5b';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#c4884c';
    for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 3, h);
    c.fillStyle = '#4b3a6e';
    c.fillRect(0, 0, w, h * 0.35);
    // Hoop
    const hx = w * 0.78;
    const hy = h * 0.34;
    c.fillStyle = '#ffffff';
    c.fillRect(hx + 10, hy - 46, 8, 60);
    c.strokeStyle = '#e8414b';
    c.lineWidth = 4;
    c.beginPath();
    c.ellipse(hx, hy, 20, 6, 0, 0, Math.PI * 2);
    c.stroke();
    // A shot every 2.4 seconds; most go in
    const shot = Math.floor(t / 2.4);
    const p = (t % 2.4) / 2.4;
    const swish = hash(shot) > 0.25;
    const bx = w * 0.3;
    const by = h * 0.55;
    const tx = swish ? hx : hx + 26;
    const x = bx + (tx - bx) * Math.min(1, p * 1.4);
    const y =
      p < 0.72
        ? by + (hy - by) * (p / 0.72) - Math.sin((p / 0.72) * Math.PI) * 70
        : hy + (p - 0.72) * 260;
    // The bear
    const jump = p < 0.2 ? Math.sin((p / 0.2) * Math.PI) * 10 : 0;
    c.fillStyle = '#3f8fd6';
    c.fillRect(w * 0.2, h * 0.62 - jump, 56, 60);
    for (const side of [-1, 1]) circle(c, w * 0.2 + 28 + side * 20, h * 0.4 - jump, 9, '#8a5a3a');
    circle(c, w * 0.2 + 28, h * 0.5 - jump, 26, '#8a5a3a');
    circle(c, w * 0.2 + 28, h * 0.55 - jump, 9, '#d9b38c');
    for (const side of [-1, 1]) circle(c, w * 0.2 + 28 + side * 9, h * 0.46 - jump, 3.5, INK);
    circle(c, x, y, 10, '#ff8a3d');
    const score = Array.from({ length: shot }, (_, i) => (hash(i) > 0.25 ? 2 : 0)).reduce(
      (a: number, b) => a + b,
      0,
    );
    label(c, `BEARS ${score + (swish && p > 0.75 ? 2 : 0)}`, 70, 20, 18);
    if (p > 0.75) caption(c, w, swish ? 'SWISH!' : 'Off the rim!');
  },
};

const FISH_TANK: Show = {
  title: 'Fish Tank',
  color: '#3f8fd6',
  draw(c, w, h, t) {
    const water = c.createLinearGradient(0, 0, 0, h);
    water.addColorStop(0, '#5fc4ff');
    water.addColorStop(1, '#1f5fa8');
    c.fillStyle = water;
    c.fillRect(0, 0, w, h);
    // Sand and swaying seaweed
    c.fillStyle = '#f0d58a';
    c.fillRect(0, h - 26, w, 26);
    c.strokeStyle = '#3fa86b';
    c.lineWidth = 7;
    c.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const x = 20 + i * 58;
      c.beginPath();
      c.moveTo(x, h - 20);
      for (let s = 1; s <= 5; s++)
        c.lineTo(x + Math.sin(t * 1.5 + i + s * 0.8) * 6, h - 20 - s * 18);
      c.stroke();
    }
    c.lineCap = 'butt';
    // Fish, swimming both ways
    const fish = ['#ff9f3a', '#ffd84d', '#ff7aa8', '#9f7bff', '#ffffff'];
    for (let i = 0; i < 6; i++) {
      const dir = i % 2 ? 1 : -1;
      const speed = 25 + hash(i) * 30;
      const span = w + 80;
      let x = ((t * speed + hash(i + 9) * span) % span) - 40;
      if (dir < 0) x = w - x;
      const y = 30 + hash(i + 3) * (h - 90) + Math.sin(t * 2 + i) * 6;
      c.fillStyle = fish[i % fish.length]!;
      c.beginPath();
      c.moveTo(x - dir * 14, y);
      c.lineTo(x - dir * 26, y - 9);
      c.lineTo(x - dir * 26, y + 9);
      c.closePath();
      c.fill();
      c.beginPath();
      c.ellipse(x, y, 16, 10, 0, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = INK;
      c.stroke();
      circle(c, x + dir * 8, y - 2, 2.5, INK);
    }
    // Bubbles
    c.strokeStyle = 'rgba(255,255,255,0.8)';
    c.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const p = (t * 0.25 + hash(i)) % 1;
      c.beginPath();
      c.arc(
        30 + hash(i + 20) * (w - 60) + Math.sin(t * 3 + i) * 4,
        h - 30 - p * (h - 30),
        3 + hash(i + 5) * 4,
        0,
        Math.PI * 2,
      );
      c.stroke();
    }
  },
};

const SUNSET_HILLS: Show = {
  title: 'Sunset Hills',
  color: '#ff7a5a',
  draw(c, w, h, t) {
    // The sun sinks over the show; the sky warms as it goes.
    const p = t / 24;
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, `hsl(${260 - p * 30}, 60%, ${55 - p * 20}%)`);
    sky.addColorStop(1, `hsl(${30 - p * 15}, 95%, ${65 - p * 10}%)`);
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    circle(c, w * 0.6, h * 0.35 + p * h * 0.4, 30, '#ffd84d');
    const hills: [string, number, number][] = [
      ['#7b4bd1', 0.62, 0.4],
      ['#5a3a9a', 0.72, 0.7],
      ['#3a2456', 0.84, 1.1],
    ];
    for (const [color, base, f] of hills) {
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) c.lineTo(x, h * base + Math.sin(x * 0.02 * f + f * 3) * 18);
      c.lineTo(w, h);
      c.closePath();
      c.fill();
    }
    // A flock of birds flapping across
    c.strokeStyle = INK;
    c.lineWidth = 2.5;
    for (let i = 0; i < 5; i++) {
      const x = ((t * 22 + i * 26) % (w + 100)) - 50;
      const y = h * 0.25 + (i % 3) * 12 + Math.sin(t + i) * 4;
      const flap = Math.sin(t * 8 + i) * 5;
      c.beginPath();
      c.moveTo(x - 8, y - flap);
      c.lineTo(x, y);
      c.lineTo(x + 8, y - flap);
      c.stroke();
    }
  },
};

const SONGS = ['Lucky Seven Shuffle', 'Chip Chums Theme', 'Roulette Rumba', 'All In (Acoustic)'];

const CHILL_RADIO: Show = {
  title: 'Chill Chips Radio',
  color: '#9f7bff',
  draw(c, w, h, t) {
    c.fillStyle = '#24163a';
    c.fillRect(0, 0, w, h);
    // Equalizer bars, bouncing to a made-up beat
    const bars = 16;
    const bw = (w - 40) / bars;
    for (let i = 0; i < bars; i++) {
      const v =
        0.3 +
        0.35 * Math.abs(Math.sin(t * 3 + i * 0.6)) +
        0.3 * Math.abs(Math.sin(t * 7.3 + i * 1.7));
      const bh = v * h * 0.55;
      c.fillStyle = `hsl(${260 + i * 6}, 80%, 65%)`;
      c.fillRect(20 + i * bw + 2, h * 0.78 - bh, bw - 4, bh);
    }
    // Floating music notes
    c.fillStyle = '#ffd84d';
    c.font = `900 26px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 0; i < 4; i++) {
      const p = (t * 0.2 + i / 4) % 1;
      c.globalAlpha = Math.sin(p * Math.PI);
      c.fillText(i % 2 ? '♪' : '♫', 40 + i * 100 + Math.sin(t + i) * 10, h * 0.7 - p * h * 0.6);
    }
    c.globalAlpha = 1;
    c.fillStyle = '#000000';
    c.fillRect(0, h - 34, w, 34);
    label(c, `♪ Now playing: ${SONGS[Math.floor(t / 6) % SONGS.length]}`, w / 2, h - 17, 16);
  },
};

const DISCO_DICE: Show = {
  title: 'Disco Dice',
  color: '#ff7aa8',
  draw(c, w, h, t) {
    c.fillStyle = '#1a0f2e';
    c.fillRect(0, 0, w, h);
    // Light beams sweeping from the disco ball
    const bx = w / 2;
    const by = 28;
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 2 + Math.sin(t * 0.9 + i * 1.1) * 0.9;
      c.fillStyle = `hsla(${i * 60 + t * 40}, 90%, 65%, 0.35)`;
      c.beginPath();
      c.moveTo(bx, by);
      c.lineTo(bx + Math.cos(a - 0.08) * 400, by + Math.sin(a - 0.08) * 400);
      c.lineTo(bx + Math.cos(a + 0.08) * 400, by + Math.sin(a + 0.08) * 400);
      c.closePath();
      c.fill();
    }
    circle(c, bx, by, 20, '#d8d8e8');
    // Checkered dance floor
    for (let x = 0; x < w; x += 32)
      for (let y = h * 0.72; y < h; y += 16) {
        const lit = (Math.floor(x / 32) + Math.floor(y / 16) + Math.floor(t * 4)) % 3 === 0;
        c.fillStyle = lit ? `hsl(${(x + t * 90) % 360}, 80%, 60%)` : '#3a2456';
        c.fillRect(x, y, 31, 15);
      }
    // Two dice dancing
    for (const [i, x] of [w * 0.35, w * 0.65].entries()) {
      const hop = Math.abs(Math.sin(t * 4 + i * 1.5)) * 22;
      const tilt = Math.sin(t * 4 + i) * 0.25;
      c.save();
      c.translate(x, h * 0.6 - hop);
      c.rotate(tilt);
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.roundRect(-24, -24, 48, 48, 9);
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = INK;
      c.stroke();
      const pips = (Math.floor(t * 2 + i * 3) % 6) + 1;
      const spots: Record<number, [number, number][]> = {
        1: [[0, 0]],
        2: [
          [-1, -1],
          [1, 1],
        ],
        3: [
          [-1, -1],
          [0, 0],
          [1, 1],
        ],
        4: [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ],
        5: [
          [-1, -1],
          [1, -1],
          [0, 0],
          [-1, 1],
          [1, 1],
        ],
        6: [
          [-1, -1],
          [1, -1],
          [-1, 0],
          [1, 0],
          [-1, 1],
          [1, 1],
        ],
      };
      c.fillStyle = INK;
      for (const [sx, sy] of spots[pips]!) {
        c.beginPath();
        c.arc(sx * 12, sy * 12, 4.5, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }
  },
};

const STAND_UP_FROG: Show = {
  title: 'Stand-Up Frog',
  color: '#5fd38d',
  draw(c, w, h, t) {
    // A dark club with a spotlight and a brick wall
    c.fillStyle = '#3a1f2e';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#5a2f3e';
    for (let y = 0; y < h * 0.75; y += 18)
      for (let x = (y / 18) % 2 ? -20 : 0; x < w; x += 40) c.fillRect(x + 2, y + 2, 36, 14);
    c.fillStyle = 'rgba(255, 240, 180, 0.25)';
    c.beginPath();
    c.moveTo(w / 2 - 20, 0);
    c.lineTo(w / 2 + 20, 0);
    c.lineTo(w / 2 + 90, h * 0.85);
    c.lineTo(w / 2 - 90, h * 0.85);
    c.fill();
    c.fillStyle = '#2a1838';
    c.fillRect(0, h * 0.85, w, h * 0.15);
    // The mic stand
    c.strokeStyle = '#9aa0b5';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(w / 2 + 30, h * 0.85);
    c.lineTo(w / 2 + 30, h * 0.42);
    c.stroke();
    circle(c, w / 2 + 30, h * 0.4, 7, '#5b5b6e');
    // The frog, bouncing on the punchline
    const joke = Math.floor(t / 5);
    const p = (t % 5) / 5;
    const bounce = p > 0.7 ? Math.abs(Math.sin(t * 12)) * 6 : 0;
    const fx = w / 2 - 10;
    const fy = h * 0.6 - bounce;
    c.fillStyle = '#3fa86b';
    c.beginPath();
    c.ellipse(fx, fy + 30, 34, 26, 0, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = INK;
    c.stroke();
    circle(c, fx, fy, 30, '#5fd38d');
    for (const side of [-1, 1]) {
      circle(c, fx + side * 16, fy - 24, 11, '#5fd38d');
      circle(c, fx + side * 16, fy - 24, 5, INK);
    }
    c.beginPath();
    c.arc(fx, fy + 4, 14, 0.15 * Math.PI, 0.85 * Math.PI);
    c.stroke();
    const jokes = [
      'Why did the chip cross the road? To get to the other STACK.',
      'I bet on a frog race. It was un-BELIEVE-a-bull... ribbit.',
      'My roulette strategy? Red. Black. Snacks.',
      'The slot machine and I? We just CLICK.',
    ];
    if (p < 0.7)
      caption(
        c,
        w,
        jokes[joke % jokes.length]!.split('?')[0]! +
          (jokes[joke % jokes.length]!.includes('?') ? '?' : ''),
      );
    else {
      caption(c, w, 'BA-DUM-TSS!');
      label(c, 'HA HA HA', w * 0.2, h * 0.75 + Math.sin(t * 9) * 4, 18);
      label(c, 'LOL', w * 0.82, h * 0.7 + Math.cos(t * 9) * 4, 18);
    }
  },
};

const LUCKY_LOTTO: Show = {
  title: 'Lucky Lotto',
  color: '#ffd84d',
  draw(c, w, h, t) {
    c.fillStyle = '#2b7fd6';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 12; i++) {
      c.fillStyle = i % 2 ? '#3f8fe6' : '#2b7fd6';
      c.beginPath();
      c.moveTo(w * 0.3, h * 0.45);
      const a0 = (i / 12) * Math.PI * 2 + t * 0.2;
      c.lineTo(w * 0.3 + Math.cos(a0) * 500, h * 0.45 + Math.sin(a0) * 500);
      c.lineTo(w * 0.3 + Math.cos(a0 + 0.52) * 500, h * 0.45 + Math.sin(a0 + 0.52) * 500);
      c.fill();
    }
    // The tumbling globe of balls
    const gx = w * 0.3;
    const gy = h * 0.45;
    c.fillStyle = 'rgba(255,255,255,0.25)';
    c.beginPath();
    c.arc(gx, gy, 60, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = '#ffffff';
    c.stroke();
    const colors = ['#e8414b', '#ffd84d', '#5fd38d', '#ff7aa8', '#9f7bff', '#ff9f3a'];
    for (let i = 0; i < 14; i++) {
      const a = t * (2 + hash(i) * 3) + i;
      const r = 20 + hash(i + 7) * 30;
      circle(c, gx + Math.cos(a) * r, gy + Math.sin(a * 1.3) * r, 8, colors[i % colors.length]!);
    }
    // A ball drawn every 3 seconds, lined up on the right
    const drawn = Math.min(6, Math.floor(t / 3));
    const draw = Math.floor(t / 24);
    for (let i = 0; i < drawn; i++) {
      const x = w * 0.58 + (i % 3) * 52;
      const y = h * 0.3 + Math.floor(i / 3) * 56;
      circle(c, x, y, 22, colors[i % colors.length]!);
      circle(c, x, y, 13, '#ffffff');
      c.fillStyle = INK;
      c.font = `900 14px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(1 + Math.floor(hash(draw * 10 + i) * 49)), x, y + 1);
    }
    label(c, "TONIGHT'S LUCKY NUMBERS", w / 2, 18, 16);
  },
};

export const CHANNELS: Channel[] = [
  { name: 'CC Toons', logo: 'CC TOONS', shows: [CRITTER_CHEF, SPACE_BUNNIES] },
  { name: 'Chip News 24', logo: 'NEWS 24', shows: [CHIP_NEWS, WEATHER] },
  { name: 'Chip Sports', logo: 'SPORTS', shows: [SNAIL_SPRINT, HOOP_BEARS] },
  { name: 'Nature Nook', logo: 'NATURE', shows: [FISH_TANK, SUNSET_HILLS] },
  { name: 'CC Tunes', logo: 'TUNES', shows: [CHILL_RADIO, DISCO_DICE] },
  { name: 'Fun Zone', logo: 'FUN ZONE', shows: [STAND_UP_FROG, LUCKY_LOTTO] },
];
