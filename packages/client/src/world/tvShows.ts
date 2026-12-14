/**
 * What's on TV: six channels of cartoon programming, all drawn in code on a
 * canvas. Each channel runs a lineup of shows a few minutes long, with an ad
 * break after each one (see tvChannel.ts), and every airing is a new episode.
 *
 * 1. CC Toons: Critter Chef (a new recipe each episode), Space Bunnies (a new
 *    planet each mission)
 * 2. Chip News 24: the newscast and the weather (tvNews.ts)
 * 3. Chip Sports: a live basketball game and the snail league (tvSports.ts)
 * 4. Nature Nook: a fish tank and a sunset, with nature facts
 * 5. CC Tunes: the radio and a disco (tvFun.ts)
 * 6. Fun Zone: a stand-up frog and the lotto draw (tvFun.ts)
 */
import type { Channel, Show } from './tvChannel';
import { CHILL_RADIO, AD_BREAK, LUCKY_LOTTO, STAND_UP_FROG } from './tvFun';
import { CHIP_NEWS, WEATHER } from './tvNews';
import { HOOP_BEARS, SNAIL_SPRINT } from './tvSports';
import { INK, bunnyHead, caption, circle, hash, label } from './tvDraw';
import { drawRace, raceFeed } from '../ui/horsesLogic';

interface Dish {
  name: string;
  colors: [string, string, string];
  steps: string[];
}

export const DISHES: Dish[] = [
  {
    name: 'Carrot Cake',
    colors: ['#ff8a3d', '#fff3e0', '#c47a3a'],
    steps: [
      'grate three big carrots',
      'whisk the eggs and sugar',
      'fold in the flour',
      'bake until golden',
      'spread on the frosting',
    ],
  },
  {
    name: 'Lucky Stew',
    colors: ['#e8414b', '#ff8a3d', '#5fd38d'],
    steps: [
      'chop the potatoes',
      'brown the onions',
      'add a splash of broth',
      'toss in the peas',
      'simmer for a while',
    ],
  },
  {
    name: 'Clover Salad',
    colors: ['#5fd38d', '#3fa86b', '#ffd84d'],
    steps: [
      'wash four-leaf clovers',
      'slice the cucumbers',
      'add sunflower seeds',
      'squeeze a lemon',
      'toss it all together',
    ],
  },
  {
    name: 'Cheese Pizza',
    colors: ['#ffd84d', '#e8414b', '#f5f0e6'],
    steps: [
      'stretch the dough',
      'spread tomato sauce',
      'sprinkle lots of cheese',
      'bake until bubbly',
      'cut into eight slices',
    ],
  },
  {
    name: 'Berry Pancakes',
    colors: ['#9f7bff', '#e8414b', '#ffd84d'],
    steps: [
      'mix the batter',
      'heat the pan',
      'pour little circles',
      'drop in the berries',
      'flip them high!',
    ],
  },
  {
    name: 'Pumpkin Soup',
    colors: ['#ff9f3a', '#ff8a3d', '#5fd38d'],
    steps: [
      'scoop out the pumpkin',
      'roast it until soft',
      'blend it smooth',
      'stir in some cream',
      'top with seeds',
    ],
  },
  {
    name: 'Fish Tacos',
    colors: ['#f5f0e6', '#5fd38d', '#ff8a3d'],
    steps: [
      'season the fish',
      'grill it gently',
      'warm the tortillas',
      'add crunchy cabbage',
      'drizzle the sauce',
    ],
  },
  {
    name: 'Honey Cookies',
    colors: ['#ffd84d', '#c47a3a', '#fff3e0'],
    steps: [
      'cream the butter',
      'stir in the honey',
      'roll little balls',
      'press with a fork',
      'bake for ten minutes',
    ],
  },
];

export function dishOf(episode: number): Dish {
  return DISHES[Math.floor(hash(episode * 7) * DISHES.length)]!;
}

/** What the chef says over an episode: an intro, each step, and the taste test. */
export function chefScript(dish: Dish): string[] {
  const stars = '★'.repeat(4 + (dish.name.length % 2));
  return [
    `Welcome to Critter Chef! Today: ${dish.name}!`,
    ...dish.steps.map((s, i) => `Step ${i + 1}: ${s}.`),
    'Into the pot it goes. Mmm, smell that!',
    `Taste test... ${stars} Delicious!`,
  ];
}

interface Planet {
  name: string;
  color: string;
  distance: number;
}

export const PLANETS: Planet[] = [
  { name: 'the Moon', color: '#d8d8e8', distance: 384_400 },
  { name: 'Mars', color: '#e8614b', distance: 225_000_000 },
  { name: 'Carrot Nebula', color: '#ff8a3d', distance: 7_777_777 },
  { name: 'Planet Cheese', color: '#ffd84d', distance: 1_234_567 },
  { name: 'Saturn', color: '#f0c070', distance: 1_200_000_000 },
  { name: 'Bubblegum Belt', color: '#ff7aa8', distance: 42_000 },
  { name: 'Neptune', color: '#3f8fd6', distance: 4_300_000_000 },
  { name: 'the Lucky Star', color: '#fff8c0', distance: 77_000_000 },
];

export function planetOf(episode: number): Planet {
  return PLANETS[Math.floor(hash(episode * 13) * PLANETS.length)]!;
}

export function spaceScript(planet: string): string[] {
  return [
    `Mission log: today we fly to ${planet}!`,
    'Fuel check: carrots full!',
    'Three... two... one... blast off!',
    'Look out the window, crew!',
    'Was that a comet? Make a wish!',
    'Snack break in zero gravity.',
    'Oops, the carrot floated away.',
    `${planet} is getting closer!`,
    'Steady... steady...',
    `Touchdown on ${planet}!`,
    'One small hop for a bunny!',
    'Time to head home. Great mission, crew!',
  ];
}

const FISH_FACTS = [
  'Goldfish can remember things for months, not seconds.',
  'A group of fish is called a school.',
  'Pufferfish puff up by gulping water.',
  'Some fish can change color to blend in.',
  'Clownfish live among sea anemones.',
  'Fish have been around for 500 million years.',
  'Seahorse dads carry the babies.',
  'Many fish can taste with their skin.',
];

const SKY_FACTS = [
  'Sunsets look red because light travels through more air.',
  'Birds often fly in V shapes to save energy.',
  'The sun is a star, about 150 million km away.',
  'Golden hour is the hour just before sunset.',
  'Hills turn purple at dusk as the blue light fades.',
  'The first star of evening is often a planet.',
];

/** A nature fact at the bottom now and then (12s on, 8s off). */
function factCaption(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  episode: number,
  facts: string[],
): void {
  if (t % 20 > 12) return;
  const fact = facts[(Math.floor(t / 20) + episode) % facts.length]!;
  c.fillStyle = 'rgba(0,0,0,0.45)';
  c.fillRect(0, h - 44, w, 44);
  caption(c, w, `Did you know? ${fact}`, h - 32, 13);
}

const CRITTER_CHEF: Show = {
  title: 'Critter Chef',
  audio: 'cartoon',
  color: '#ff9f3a',
  seconds: 240,
  subtitle: (episode) => `Today: ${dishOf(episode).name}`,
  draw(c, w, h, t, episode) {
    const dish = dishOf(episode);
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
    const veg = dish.colors;
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.6 + i / 3) % 1;
      const x = w * 0.36 + p * (w * 0.3);
      const y = h * 0.4 - Math.sin(p * Math.PI) * 70;
      circle(c, x, y, 9, veg[i]!);
    }
    // The recipe, a step at a time, then the taste test
    const steps = chefScript(dish);
    const step = Math.min(steps.length - 1, Math.floor(t / (240 / steps.length)));
    caption(c, w, steps[step]!, 22, 16);
    label(c, dish.name, w - 8, h - 14, 13, 'right');
    label(
      c,
      `STEP ${Math.min(step + 1, dish.steps.length)} OF ${dish.steps.length}`,
      8,
      h - 14,
      12,
      'left',
    );
  },
};

const SPACE_BUNNIES: Show = {
  title: 'Space Bunnies',
  audio: 'cartoon',
  color: '#7b4bd1',
  seconds: 240,
  subtitle: (episode) => `Mission to ${planetOf(episode).name}`,
  draw(c, w, h, t, episode) {
    const planet = planetOf(episode);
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
    // The destination grows as they get closer.
    const near = Math.min(1, t / 200);
    circle(c, w - 40 - near * 30, h * 0.3, 8 + near * 46, planet.color);
    const lines = spaceScript(planet.name);
    caption(c, w, lines[Math.min(lines.length - 1, Math.floor(t / 20))]!, 22, 16);
    label(
      c,
      `${Math.max(0, Math.round((1 - near) * planet.distance)).toLocaleString('en-US')} km to go`,
      8,
      h - 14,
      12,
      'left',
    );
  },
};

const FISH_TANK: Show = {
  title: 'Fish Tank',
  audio: 'nature',
  color: '#3f8fd6',
  seconds: 300,
  draw(c, w, h, t, episode) {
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
    factCaption(c, w, h, t, episode, FISH_FACTS);
  },
};

const SUNSET_HILLS: Show = {
  title: 'Sunset Hills',
  audio: 'nature',
  color: '#ff7a5a',
  seconds: 240,
  draw(c, w, h, t, episode) {
    // The sun sinks over the show; the sky warms as it goes.
    const p = t / 240;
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
    factCaption(c, w, h, t, episode, SKY_FACTS);
  },
};

const DISCO_DICE: Show = {
  title: 'Disco Dice',
  audio: 'music',
  color: '#ff7aa8',
  seconds: 180,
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
    label(c, `DANCE-OFF ROUND ${Math.floor(t / 30) + 1}`, w / 2, h - 14, 13);
  },
};

/**
 * Live from Chip Downs: the race book's real races (whatever the race book
 * upstairs last showed this lobby), so the odds on the TV are the odds you
 * can bet.
 */
function liveRacing(title: string, subtitle: string): Show {
  return {
    title,
    audio: 'sports',
    color: '#2fae64',
    seconds: 300,
    subtitle: () => subtitle,
    draw: (c, w, h) => drawRace(c, w, h, raceFeed.view, raceFeed.now()),
  };
}

/** A channel's shows, each followed by an ad break. */
function withAds(...shows: Show[]): Show[] {
  return shows.flatMap((s) => [s, AD_BREAK]);
}

export const CHANNELS: Channel[] = [
  { name: 'CC Toons', logo: 'CC TOONS', shows: withAds(CRITTER_CHEF, SPACE_BUNNIES) },
  { name: 'Chip News 24', logo: 'NEWS 24', shows: withAds(CHIP_NEWS, WEATHER) },
  { name: 'Chip Sports', logo: 'SPORTS', shows: withAds(HOOP_BEARS, SNAIL_SPRINT) },
  { name: 'Nature Nook', logo: 'NATURE', shows: withAds(FISH_TANK, SUNSET_HILLS) },
  { name: 'CC Tunes', logo: 'TUNES', shows: withAds(CHILL_RADIO, DISCO_DICE) },
  { name: 'Fun Zone', logo: 'FUN ZONE', shows: withAds(STAND_UP_FROG, LUCKY_LOTTO) },
  {
    name: 'Chip Downs',
    logo: 'RACING',
    shows: withAds(
      liveRacing('Chip Downs Live', 'Bet upstairs at the race book'),
      liveRacing('Post Time', 'Every race, live'),
    ),
  },
];
