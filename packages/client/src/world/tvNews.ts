/**
 * Chip News 24: a six-minute newscast and a three-minute weather report.
 *
 * The newscast runs 18 stories (20 seconds each) from a bank of stories, in a
 * new order every airing: a headline in the lower third, a picture over the
 * anchor's shoulder, and the story told in three lines of subtitles. The
 * ticker runs the headlines coming up.
 */
import { FONT } from '../style/toon';
import type { Show } from './tvChannel';
import { INK, caption, circle, emoji, fitText, hash, label, order } from './tvDraw';

interface Story {
  icon: string;
  tag: 'TOP STORY' | 'BREAKING' | 'LOCAL' | 'SPORTS' | 'MONEY' | 'WEIRD NEWS';
  head: string;
  lines: [string, string, string];
}

export const STORIES: Story[] = [
  {
    icon: '🎰',
    tag: 'TOP STORY',
    head: 'Slot machine hits 777 three times in one night',
    lines: [
      'Players say the machine "just felt lucky".',
      'Engineers checked it: perfectly fair, just a good night.',
      'The machine declined to comment.',
    ],
  },
  {
    icon: '🎲',
    tag: 'BREAKING',
    head: 'Craps table opens on the Games Floor',
    lines: [
      'Shooters lined up before the doors even opened.',
      'Stickman Bunny: "Yo-leven! I have waited years to say that."',
      'Place your bets: the dice are already rolling.',
    ],
  },
  {
    icon: '🐸',
    tag: 'LOCAL',
    head: 'Frog comedian sells out the Fun Zone again',
    lines: [
      'Critics call his act "ribbit-ing".',
      'He claims every joke is a fresh one.',
      'Every single one was not.',
    ],
  },
  {
    icon: '🥕',
    tag: 'MONEY',
    head: 'Carrot prices soar as bunnies go all in',
    lines: [
      'Analysts blame a run on carrot cake at the bar.',
      'Rabbits say they are "just snacking responsibly".',
      'Lettuce futures are holding steady.',
    ],
  },
  {
    icon: '🌧️',
    tag: 'LOCAL',
    head: 'Rain expected; casino stays perfectly dry',
    lines: [
      'Experts point to "the roof" as the main reason.',
      'Umbrellas are welcome but not needed indoors.',
      'Wanda has the full forecast after the break.',
    ],
  },
  {
    icon: '🃏',
    tag: 'TOP STORY',
    head: 'Blackjack dealer stands on soft 17, as always',
    lines: [
      'Some players asked: why not hit again?',
      'House rule: dealers stand on every 17, soft or hard.',
      'It is the friendlier rule for players.',
    ],
  },
  {
    icon: '🐌',
    tag: 'SPORTS',
    head: 'Snail Sprint League enters its big week',
    lines: [
      'Turbo has won four heats in a row.',
      'Rivals accuse him of "excessive zoom".',
      'Catch every heat live on Chip Sports.',
    ],
  },
  {
    icon: '🏀',
    tag: 'SPORTS',
    head: 'Hoop Bears sell out the arena',
    lines: [
      'Fans painted their faces honey gold.',
      'The coach promised "more dunks than ever".',
      'Tip-off tonight on Chip Sports.',
    ],
  },
  {
    icon: '🍋',
    tag: 'LOCAL',
    head: 'Bar launches the Lucky Lemonade',
    lines: [
      'Bartender: "It is sour, sweet, and a little bit lucky."',
      'Early reviews: five out of five lemons.',
      'Hold F to sip, responsibly.',
    ],
  },
  {
    icon: '🎡',
    tag: 'BREAKING',
    head: 'Giant prize wheel spotted being built',
    lines: [
      'Workers were seen carrying 24 colorful slices.',
      'Insiders hint at a 5x top prize.',
      'No word yet on when it will spin.',
    ],
  },
  {
    icon: '🐎',
    tag: 'BREAKING',
    head: 'Horse racing coming soon, sources say',
    lines: [
      'Cartoon horses have been seen practicing at night.',
      'One of them reportedly "neighed with confidence".',
      'More on this story as it develops.',
    ],
  },
  {
    icon: '🐱',
    tag: 'WEIRD NEWS',
    head: 'Cat wins three hands in a row, refuses to explain',
    lines: [
      'Witnesses say she simply blinked slowly.',
      'The other players are still thinking about it.',
      'She has since taken a nap.',
    ],
  },
  {
    icon: '🔴',
    tag: 'WEIRD NEWS',
    head: 'Roulette wheel still round, experts confirm',
    lines: [
      'A panel of scientists measured it twice.',
      'Conclusion: "Yep. Round."',
      'Their next study: is the ball also round?',
    ],
  },
  {
    icon: '💵',
    tag: 'MONEY',
    head: 'Cashier reports record chip exchanges',
    lines: [
      'Players are cashing in before trying the new games.',
      'The cashier says the line moves "chip-chop".',
      'Remember: chips at the tables, cash at the cashier.',
    ],
  },
  {
    icon: '🛋️',
    tag: 'LOCAL',
    head: 'Lounge couches voted comfiest in town',
    lines: [
      'Regulars report naps "of the highest quality".',
      'One raccoon has not stood up since Tuesday.',
      'Staff say he is "fine, just very relaxed".',
    ],
  },
  {
    icon: '📺',
    tag: 'LOCAL',
    head: 'Six channels now on every casino TV',
    lines: [
      'Walk up to any TV and press E to flip.',
      'Viewers say the news is "pretty good, actually".',
      'Thank you for watching. Seriously.',
    ],
  },
  {
    icon: '🌙',
    tag: 'LOCAL',
    head: 'Night sky over the casino "extra sparkly"',
    lines: [
      'Astronomers credit a clear sky and neon signs.',
      'Space Bunnies claim they flew past it on Tuesday.',
      'Tune in to CC Toons for their side of the story.',
    ],
  },
  {
    icon: '🍕',
    tag: 'WEIRD NEWS',
    head: 'Pizza delivered to the wrong table, wins anyway',
    lines: [
      'The pizza was placed on red by mistake.',
      'Red came up. The pizza is now "up 35 slices".',
      'Pizza experts call it a first.',
    ],
  },
  {
    icon: '🦝',
    tag: 'TOP STORY',
    head: 'Raccoon anchor celebrates 1,000th broadcast',
    lines: [
      'Colleagues threw a surprise party in the studio.',
      'The cake was "mysteriously gone" by the end.',
      'He denies everything.',
    ],
  },
  {
    icon: '🎵',
    tag: 'LOCAL',
    head: 'Chill Chips Radio tops the casino charts',
    lines: [
      '"Lucky Seven Shuffle" is the number one song.',
      'Fans have played it more than 700 times.',
      'Listen on CC Tunes.',
    ],
  },
  {
    icon: '🐻',
    tag: 'SPORTS',
    head: 'Bear sinks half-court shot, then sits down',
    lines: [
      '"I was tired," he explained.',
      'The crowd gave him a standing ovation.',
      'He did not see it. He was asleep.',
    ],
  },
  {
    icon: '🐟',
    tag: 'LOCAL',
    head: 'Nature Nook fish tank gets two new residents',
    lines: [
      'A pufferfish and a very calm goldfish moved in.',
      'The goldfish has already forgotten.',
      'Watch them on Nature Nook.',
    ],
  },
  {
    icon: '🧀',
    tag: 'MONEY',
    head: 'Cheese market crumbles after mouse sell-off',
    lines: [
      'Mice dumped their cheddar for chips.',
      'Brie is down; gouda is "going strong".',
      'Swiss is full of holes, as usual.',
    ],
  },
  {
    icon: '🚀',
    tag: 'BREAKING',
    head: 'Space Bunnies return from the Carrot Nebula',
    lines: [
      'The crew reports "lots of carrots, zero gravity".',
      'Mission control asked them to wipe their feet.',
      'Full story on CC Toons.',
    ],
  },
  {
    icon: '🎟️',
    tag: 'LOCAL',
    head: 'Lucky Lotto numbers drawn live tonight',
    lines: [
      'Six balls, 49 numbers, endless excitement.',
      'Last week, nobody matched all six.',
      'Watch the draw on the Fun Zone.',
    ],
  },
  {
    icon: '🏆',
    tag: 'TOP STORY',
    head: 'High Roller Room sees its biggest pot yet',
    lines: [
      'A fox pushed all in with a pair of twos.',
      'Then the river brought a third two.',
      'The table is still talking about it.',
    ],
  },
  {
    icon: '🧦',
    tag: 'WEIRD NEWS',
    head: 'Lucky socks sales up 300 percent',
    lines: [
      'Players swear they help.',
      'Scientists swear they do not.',
      'Everyone agrees they are comfy.',
    ],
  },
  {
    icon: '🌭',
    tag: 'LOCAL',
    head: 'Street vendor outside the casino now sells hot dogs',
    lines: [
      'The line stretches all the way to the crosswalk.',
      'Ketchup or mustard? The debate rages on.',
      'Both, says our anchor. Always both.',
    ],
  },
  {
    icon: '📉',
    tag: 'MONEY',
    head: 'Players learn the house edge, are mildly surprised',
    lines: [
      'Roulette keeps 2.7 percent over time.',
      'Craps odds bets? No edge at all.',
      'Play for fun, and take breaks.',
    ],
  },
  {
    icon: '🎤',
    tag: 'LOCAL',
    head: 'Karaoke night announced for the lounge',
    lines: [
      'Sign-ups open now at the bar.',
      'The frog has already booked every slot.',
      'Management is "looking into it".',
    ],
  },
  {
    icon: '🐢',
    tag: 'SPORTS',
    head: 'Turtle files appeal to join the Snail League',
    lines: [
      'League officials say turtles are "too fast".',
      'The turtle took four hours to respond.',
      'The appeal continues.',
    ],
  },
  {
    icon: '❄️',
    tag: 'LOCAL',
    head: 'Ice machine at the bar fixed at last',
    lines: [
      'Drinks are cold again; customers cheered.',
      'The repair took a wrench and "a pep talk".',
      'Lemonade sales are already up.',
    ],
  },
  {
    icon: '🦉',
    tag: 'WEIRD NEWS',
    head: 'Owl stays up all night at the poker table',
    lines: [
      '"I always play the late game," he said.',
      'He folded every hand until sunrise.',
      'Then went all in. And won.',
    ],
  },
  {
    icon: '🎈',
    tag: 'LOCAL',
    head: 'Balloons released for the casino birthday',
    lines: [
      'Hundreds floated over the street at noon.',
      'One got stuck on the Games Floor sign.',
      'It is now a beloved landmark.',
    ],
  },
  {
    icon: '⭐',
    tag: 'TOP STORY',
    head: 'Chip Chums named "friendliest casino around"',
    lines: [
      'Visitors praised the dealers and the couches.',
      'And the TV. Mostly the TV.',
      'Thank you for watching Chip News.',
    ],
  },
  {
    icon: '🦊',
    tag: 'SPORTS',
    head: 'Foxes beat Badgers in triple overtime',
    lines: [
      'Final score: 112 to 110.',
      'The winning bucket came with one second left.',
      'Highlights tonight on Chip Sports.',
    ],
  },
];

const STORY_SECONDS = 20;
const TAG_COLORS: Record<Story['tag'], string> = {
  'TOP STORY': '#e8414b',
  BREAKING: '#ff3d3d',
  LOCAL: '#2b7fd6',
  SPORTS: '#ff9f3a',
  MONEY: '#2fae64',
  'WEIRD NEWS': '#9f7bff',
};

/** The stories in an airing, in order. */
export function newscast(episode: number): Story[] {
  return order(STORIES.length, episode)
    .slice(0, 18)
    .map((i) => STORIES[i]!);
}

function anchor(c: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  const nod = Math.sin(t * 3) * 2;
  // Suit, then a raccoon head with its mask
  c.fillStyle = INK;
  c.beginPath();
  c.roundRect(x - 44, y + 10, 88, 60, 16);
  c.fill();
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.moveTo(x - 10, y + 12);
  c.lineTo(x, y + 34);
  c.lineTo(x + 10, y + 12);
  c.fill();
  c.fillStyle = '#e8414b';
  c.fillRect(x - 3, y + 16, 6, 16);
  for (const side of [-1, 1]) circle(c, x + side * 22, y - 34 + nod, 9, '#9aa0b5');
  circle(c, x, y - 10 + nod, 32, '#9aa0b5');
  c.fillStyle = INK;
  c.beginPath();
  c.roundRect(x - 26, y - 22 + nod, 52, 16, 8);
  c.fill();
  for (const side of [-1, 1]) circle(c, x + side * 12, y - 14 + nod, 4.5, '#ffffff');
  circle(c, x, y + 4 + nod, 5, INK);
  // Talking: the mouth opens and closes
  const open = Math.abs(Math.sin(t * 9)) * 4;
  c.fillStyle = INK;
  c.beginPath();
  c.ellipse(x, y + 13 + nod, 6, 1 + open, 0, 0, Math.PI * 2);
  c.fill();
}

export const CHIP_NEWS: Show = {
  title: 'Chip News',
  audio: 'talk',
  color: '#2b7fd6',
  seconds: 360,
  subtitle: () => 'LIVE',
  draw(c, w, h, t, episode) {
    const stories = newscast(episode);
    const n = Math.min(stories.length - 1, Math.floor(t / STORY_SECONDS));
    const st = t - n * STORY_SECONDS;
    const story = stories[n]!;
    // Studio
    c.fillStyle = '#1f5fa8';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#2b7fd6';
    for (let i = 0; i < 7; i++) c.fillRect(i * 64 - ((t * 6) % 64), 0, 26, h);
    // The picture over the anchor's shoulder, sliding in with each story
    const slide = Math.min(1, st / 0.5);
    const bx = w * 0.5 + (1 - slide) * w * 0.6;
    c.fillStyle = TAG_COLORS[story.tag];
    c.beginPath();
    c.roundRect(bx, 44, w * 0.46, 64, 10);
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = '#ffffff';
    c.stroke();
    emoji(c, story.icon, bx + w * 0.23, 77 + Math.sin(t * 2) * 2, 44);
    // The anchor at the desk
    anchor(c, w * 0.24, h * 0.4, t);
    c.fillStyle = '#ffc83d';
    c.fillRect(w * 0.04, h * 0.5, w * 0.42, 12);
    // Header: logo and a blinking LIVE
    c.fillStyle = '#e8414b';
    c.fillRect(10, 10, 132, 28);
    c.fillStyle = '#ffffff';
    c.font = `900 19px ${FONT}`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText('CHIP NEWS', 18, 25);
    if (Math.floor(t * 1.5) % 2) circle(c, 156, 24, 5, '#ff3d3d');
    label(c, 'LIVE', 166, 25, 13, 'left');
    // Lower third: the story's tag and headline, then the subtitle line
    c.fillStyle = TAG_COLORS[story.tag];
    c.fillRect(0, h - 78, 96, 22);
    fitText(c, story.tag, 6, h - 67, 86, 13, '#ffffff');
    c.fillStyle = '#ffffff';
    c.fillRect(0, h - 56, w, 26);
    fitText(c, story.head, 8, h - 43, w - 16, 16, INK);
    // Subtitles: the story, line by line
    const line = story.lines[Math.min(2, Math.floor(st / (STORY_SECONDS / 3)))];
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.fillRect(0, h - 104, w, 24);
    fitText(c, line ?? '', w / 2, h - 92, w - 16, 14, '#ffffff', 'center');
    // Ticker: the stories coming up
    c.fillStyle = INK;
    c.fillRect(0, h - 30, w, 30);
    c.fillStyle = '#ffd84d';
    c.font = `900 15px ${FONT}`;
    c.textAlign = 'left';
    const next = stories.slice(n + 1, n + 5).map((s) => s.head);
    const text = `COMING UP:   ${(next.length ? next : ['Thanks for watching Chip News!']).join('   ★   ')}`;
    const width = c.measureText(text).width + 80;
    c.fillText(text, w - ((st * 60) % width), h - 15);
  },
};

type Sky = 'sun' | 'cloud' | 'rain' | 'storm' | 'chips';
const SKIES: Sky[] = ['sun', 'sun', 'cloud', 'rain', 'storm', 'chips'];
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const QUIPS = [
  'Good evening! Wanda here with your Chip City weather.',
  'A warm front is moving in from the slot machines.',
  'Expect light winds near the roulette wheel.',
  'The pressure is high, especially at the poker tables.',
  'Bring an umbrella if you are walking to the casino.',
  'Chance of chips: one hundred percent, as always.',
  'A cool breeze from the lounge couches this evening.',
  'Clear skies over the Games Floor tonight.',
  'Lucky skies all week! Stay cozy out there.',
];

function skyIcon(
  c: CanvasRenderingContext2D,
  sky: Sky,
  x: number,
  y: number,
  t: number,
  s = 1,
): void {
  const icons: Record<Sky, string> = {
    sun: '☀️',
    cloud: '☁️',
    rain: '🌧️',
    storm: '⛈️',
    chips: '🪙',
  };
  emoji(c, icons[sky], x, y + Math.sin(t * 2 + x) * 2, 30 * s);
}

/** One day's weather: the sky and the high, steady for the whole airing. */
export function forecast(episode: number, day: number): { sky: Sky; high: number } {
  const r = hash(episode * 13 + day);
  return {
    sky: SKIES[Math.floor(r * SKIES.length)]!,
    high: 55 + Math.floor(hash(episode * 17 + day) * 30),
  };
}

function wanda(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  pointAt: [number, number],
): void {
  c.fillStyle = '#e8414b';
  c.fillRect(x - 35, y + 22, 70, 80);
  for (const side of [-1, 1]) {
    c.beginPath();
    c.moveTo(x + side * 26, y - 26);
    c.lineTo(x + side * 12, y - 20);
    c.lineTo(x + side * 30, y - 10);
    c.closePath();
    c.fillStyle = '#ff9f3a';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = INK;
    c.stroke();
  }
  circle(c, x, y, 28, '#ff9f3a');
  for (const side of [-1, 1]) circle(c, x + side * 10, y - 3, 4, INK);
  const sway = Math.sin(t * 1.5) * 4;
  c.strokeStyle = INK;
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(x + 31, y + 40);
  c.lineTo(pointAt[0] + sway, pointAt[1] + sway);
  c.stroke();
}

export const WEATHER: Show = {
  title: 'Weather with Wanda',
  audio: 'talk',
  color: '#3fb6e8',
  seconds: 180,
  draw(c, w, h, t, episode) {
    const segment = Math.floor(t / 30);
    const today = new Date().getDay();
    c.fillStyle = '#8fd8ff';
    c.fillRect(0, 0, w, h);
    if (segment % 2 === 0) {
      // The map: an island on a blue sea, with the day's skies around it
      c.fillStyle = '#3f8fd6';
      c.fillRect(w * 0.38, 0, w * 0.62, h);
      c.fillStyle = '#6fd38d';
      c.beginPath();
      c.ellipse(w * 0.68, h * 0.5, 95, 62, 0.3, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = INK;
      c.stroke();
      label(c, 'CHIP CITY', w * 0.68, h * 0.5, 13);
      const spots: [number, number][] = [
        [0.55, 0.3],
        [0.8, 0.32],
        [0.62, 0.72],
        [0.84, 0.68],
      ];
      spots.forEach(([x, y], i) => {
        if (t % 30 < 1 + i) return;
        const f = forecast(episode, segment * 4 + i);
        skyIcon(c, f.sky, w * x, h * y, t);
        label(c, `${f.high}°`, w * x, h * y + 24, 14);
      });
      wanda(c, w * 0.2, h * 0.5, t, [w * 0.42, h * 0.45]);
      label(
        c,
        segment === 0 ? 'TONIGHT' : segment === 2 ? 'TOMORROW' : 'THE WEEKEND',
        w * 0.2,
        18,
        18,
      );
    } else {
      // The five-day forecast
      label(c, '5-DAY FORECAST', w / 2, 18, 18);
      for (let d = 0; d < 5; d++) {
        const x = 14 + d * ((w - 28) / 5);
        const cw = (w - 28) / 5 - 6;
        const pop = Math.min(1, Math.max(0, (t % 30) - d * 0.4) * 3);
        if (pop <= 0) continue;
        c.fillStyle = d === 0 ? '#ffd84d' : '#ffffff';
        c.beginPath();
        c.roundRect(x, 36 + (1 - pop) * 20, cw, 112, 10);
        c.fill();
        c.lineWidth = 3;
        c.strokeStyle = INK;
        c.stroke();
        const f = forecast(episode, d);
        fitText(c, DAYS[(today + d) % 7]!, x + cw / 2, 52, cw - 6, 15, INK, 'center');
        skyIcon(c, f.sky, x + cw / 2, 92, t, 1.1);
        fitText(c, `${f.high}°`, x + cw / 2, 130, cw - 6, 20, INK, 'center');
      }
    }
    caption(c, w, QUIPS[(Math.floor(t / 8) + episode) % QUIPS.length]!, h - 34, 15);
  },
};
