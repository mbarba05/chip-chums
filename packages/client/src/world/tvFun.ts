/**
 * CC Tunes, the Fun Zone, and the ad breaks.
 *
 * - Chill Chips Radio: a six-minute block of songs from a playlist, with what's
 *   playing, how far in, and what's up next.
 * - Stand-Up Frog: a five-minute set, a different run of jokes every airing.
 * - Lucky Lotto: six balls drawn one at a time, then the winning numbers.
 * - Ad breaks: two 15-second ads for things around the casino (and a few that
 *   aren't).
 */
import { FONT } from '../style/toon';
import type { Show } from './tvChannel';
import { INK, caption, circle, emoji, fitText, hash, label, order } from './tvDraw';

export const SONGS: [title: string, artist: string][] = [
  ['Lucky Seven Shuffle', 'The Snake Eyes'],
  ['Chip Chums Theme', 'House Band'],
  ['Roulette Rumba', 'Señor Spin'],
  ['All In (Acoustic)', 'Fox & the Folds'],
  ['Midnight at the Craps Table', 'Boxcar Blues'],
  ['Hit Me (One More Time)', 'Dealer Dee'],
  ['Neon Lounge', 'Couch Potatoes'],
  ['Jackpot Jamboree', 'The Three Cherries'],
  ['Soft Seventeen', 'Ace & the Sixes'],
  ['Carrot Cake Groove', 'Bunny Business'],
  ['Shuffle Up and Deal', 'The River Cards'],
  ['Moonlight Over Chip City', 'Owl Orchestra'],
  ['Pocket Aces', 'Big Slick'],
  ['Lemonade Afternoon', 'The Bartenders'],
  ['Spin the Wheel', 'Wheel of Funk'],
  ['Hard Eight', 'Point Made'],
  ['Snail Mail Love Song', 'Turbo'],
  ['Cash Out Blues', 'Cashier Cat'],
];

const SONG_SECONDS = 45;

/** The songs in an airing, in order. */
export function playlist(episode: number): (typeof SONGS)[number][] {
  return order(SONGS.length, episode).map((i) => SONGS[i]!);
}

export const CHILL_RADIO: Show = {
  title: 'Chill Chips Radio',
  audio: 'music',
  color: '#9f7bff',
  seconds: SONG_SECONDS * 8,
  subtitle: () => 'Nonstop hits',
  draw(c, w, h, t, episode) {
    const songs = playlist(episode);
    const n = Math.floor(t / SONG_SECONDS);
    const st = t - n * SONG_SECONDS;
    const [title, artist] = songs[n % songs.length]!;
    const next = songs[(n + 1) % songs.length]!;
    c.fillStyle = '#24163a';
    c.fillRect(0, 0, w, h);
    const bars = 16;
    const bw = (w - 40) / bars;
    const beat = 2.5 + hash(n + episode) * 2;
    for (let i = 0; i < bars; i++) {
      const v =
        0.25 +
        0.35 * Math.abs(Math.sin(t * beat + i * 0.6)) +
        0.3 * Math.abs(Math.sin(t * 7.3 + i * 1.7));
      const bh = v * h * 0.42;
      c.fillStyle = `hsl(${(260 + i * 6 + n * 40) % 360}, 80%, 65%)`;
      c.fillRect(20 + i * bw + 2, h * 0.66 - bh, bw - 4, bh);
    }
    c.fillStyle = '#ffd84d';
    c.font = `900 24px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 0; i < 4; i++) {
      const p = (t * 0.2 + i / 4) % 1;
      c.globalAlpha = Math.sin(p * Math.PI);
      c.fillText(i % 2 ? '♪' : '♫', 40 + i * 100 + Math.sin(t + i) * 10, h * 0.6 - p * h * 0.45);
    }
    c.globalAlpha = 1;
    // Now playing, with a progress bar, and what's next
    c.fillStyle = '#000000';
    c.fillRect(0, h - 66, w, 66);
    fitText(c, `♪ ${title}`, 12, h - 50, w - 24, 18, '#ffffff');
    fitText(c, artist, 12, h - 30, w / 2, 13, '#c9b8ff');
    fitText(c, `Up next: ${next[0]}`, w - 12, h - 30, w / 2 - 20, 12, '#8f86a8', 'right');
    c.fillStyle = '#3a2e52';
    c.fillRect(12, h - 14, w - 24, 5);
    c.fillStyle = '#ffd84d';
    c.fillRect(12, h - 14, (w - 24) * (st / SONG_SECONDS), 5);
    // The DJ between songs
    if (st < 5)
      caption(
        c,
        w,
        n === 0
          ? 'DJ Kit here: welcome to Chill Chips Radio!'
          : `That was ${songs[n - 1]![0]}. Here's ${title}!`,
        22,
        15,
      );
  },
};

export const JOKES: [setup: string, punch: string][] = [
  ['Why did the chip cross the road?', 'To get to the other STACK.'],
  ['My roulette strategy?', 'Red. Black. Snacks.'],
  ['I told the slot machine a joke.', 'It didn’t get it, but it did spin.'],
  ['Why don’t dice ever argue?', 'They always roll with it.'],
  ['The dealer asked if I wanted another card.', 'I said hit me. She said “with pleasure”.'],
  ['I went all in on a frog race.', 'It was un-BELIEVE-a-bull... ribbit.'],
  ['Why did the snail join the league?', 'He heard it was a slow-paced sport.'],
  ['What do you call a bear with no ears?', 'B.'],
  ['My doctor said I need more greens.', 'So I bet on zero.'],
  ['Why are poker players great gardeners?', 'They know when to fold ’em.'],
  ['I asked the cashier for change.', 'She said “you first”.'],
  ['Why did the bunny bring a ladder?', 'To reach the high-roller room.'],
  ['What do frogs order at the bar?', 'Croak-a-cola.'],
  ['I tried to bluff the owl.', 'He just said “who?”'],
  ['Why don’t fish play poker?', 'They’re afraid of the net.'],
  ['My luck is like a soft seventeen.', 'Nobody knows what to do with it.'],
  ['I bought lucky socks.', 'Now my feet win and I lose.'],
  ['Why did the raccoon read the news?', 'For the BANDIT-width.'],
  ['What’s a craps player’s favorite dance?', 'The Yo-Leven Shuffle.'],
  ['I asked the TV for a sign.', 'It changed the channel.'],
  ['Why was the slot machine so calm?', 'It had three cherries and no worries.'],
  ['What do you call a lazy kangaroo?', 'A pouch potato.'],
  ['My stack went from 1,000 to 10.', 'I’m calling it a “minimalist phase”.'],
  ['Why did the dice go to school?', 'To improve their odds.'],
  ['What did the pond say to the frog?', 'Water you doing here?'],
  ['I play poker with my cat.', 'She always has a poker face. And a nap.'],
  ['How does a bunny stay in shape?', 'Hare-obics.'],
  ['Why did the fox bring a pencil?', 'To draw a better hand.'],
];

const JOKE_SECONDS = 12;

/** The jokes in an airing, in order. */
export function setList(episode: number): (typeof JOKES)[number][] {
  return order(JOKES.length, episode).map((i) => JOKES[i]!);
}

export const STAND_UP_FROG: Show = {
  title: 'Stand-Up Frog',
  audio: 'comedy',
  color: '#5fd38d',
  seconds: JOKE_SECONDS * 25,
  subtitle: () => 'Live at the Lily Pad',
  draw(c, w, h, t, episode) {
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
    c.fillStyle = INK;
    c.fillRect(0, h * 0.85, w, h * 0.15);
    c.strokeStyle = '#9aa0b5';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(w / 2 + 30, h * 0.85);
    c.lineTo(w / 2 + 30, h * 0.45);
    c.stroke();
    circle(c, w / 2 + 30, h * 0.43, 7, '#5b5b6e');
    const jokes = setList(episode);
    const n = Math.floor(t / JOKE_SECONDS);
    const jt = t - n * JOKE_SECONDS;
    const [setup, punch] = jokes[n % jokes.length]!;
    const punchline = jt > 6.5;
    const bounce = punchline ? Math.abs(Math.sin(t * 12)) * 6 : 0;
    const fx = w / 2 - 10;
    const fy = h * 0.64 - bounce;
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
    caption(c, w, punchline ? punch : setup, 24, 17);
    if (punchline && jt < 11) {
      label(c, 'HA HA HA', w * 0.16, h * 0.78 + Math.sin(t * 9) * 4, 16);
      label(c, 'LOL', w * 0.84, h * 0.72 + Math.cos(t * 9) * 4, 16);
      if (jt < 8) label(c, 'BA-DUM-TSS!', w * 0.8, h * 0.5, 14);
    }
  },
};

const BALL_COLORS = ['#e8414b', '#ffd84d', '#5fd38d', '#ff7aa8', '#9f7bff', '#ff9f3a'];

/** An airing's six winning numbers (1-49, no repeats), in the order they're drawn. */
export function lottoNumbers(episode: number): number[] {
  return order(49, episode)
    .slice(0, 6)
    .map((i) => i + 1);
}

export const LUCKY_LOTTO: Show = {
  title: 'Lucky Lotto',
  audio: 'talk',
  color: '#ffd84d',
  seconds: 150,
  subtitle: () => 'The live draw',
  draw(c, w, h, t, episode) {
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
    const gx = w * 0.27;
    const gy = h * 0.48;
    c.fillStyle = 'rgba(255,255,255,0.25)';
    c.beginPath();
    c.arc(gx, gy, 60, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = '#ffffff';
    c.stroke();
    for (let i = 0; i < 14; i++) {
      const a = t * (2 + hash(i) * 3) + i;
      const r = 20 + hash(i + 7) * 30;
      circle(c, gx + Math.cos(a) * r, gy + Math.sin(a * 1.3) * r, 8, BALL_COLORS[i % 6]!);
    }
    // A ball every 20 seconds after a short intro; the last one rolls out as you watch.
    const numbers = lottoNumbers(episode);
    const since = t - 10;
    const drawn = Math.max(0, Math.min(6, Math.floor(since / 20) + 1));
    const rolling = since >= 0 && since % 20 < 3 && drawn <= 6;
    for (let i = 0; i < drawn; i++) {
      const tx = w * 0.56 + (i % 3) * 54;
      const ty = h * 0.32 + Math.floor(i / 3) * 58;
      let x = tx;
      let y = ty;
      if (i === drawn - 1 && rolling) {
        const p = (since % 20) / 3;
        x = gx + (tx - gx) * p;
        y = gy + 60 + (ty - gy - 60) * p - Math.sin(p * Math.PI) * 30;
      }
      circle(c, x, y, 22, BALL_COLORS[i % 6]!);
      circle(c, x, y, 13, '#ffffff');
      c.fillStyle = INK;
      c.font = `900 14px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(numbers[i]), x, y + 1);
    }
    label(c, "TONIGHT'S LUCKY NUMBERS", w / 2, 18, 16);
    if (since < 0) caption(c, w, 'Grab your tickets: the draw is about to begin!', h - 30, 15);
    else if (drawn === 6 && since > 103)
      caption(c, w, `${numbers.join(' · ')}: check your tickets!`, h - 30, 15);
    else if (rolling) caption(c, w, `Ball number ${drawn}...`, h - 30, 16);
  },
};

interface Ad {
  icon: string;
  color: string;
  head: string;
  line: string;
}

export const ADS: Ad[] = [
  {
    icon: '💵',
    color: '#2fae64',
    head: 'Cash in at the Cashier!',
    line: 'Cash for chips, chips for cash. Fast and friendly.',
  },
  {
    icon: '🍋',
    color: '#ffd84d',
    head: 'Lucky Lemonade',
    line: 'Now at the bar! Sour, sweet, a little bit lucky.',
  },
  {
    icon: '🎲',
    color: '#ff8a3d',
    head: 'Roll the bones upstairs',
    line: 'Craps on the Games Floor. Come on, seven!',
  },
  {
    icon: '🃏',
    color: '#2b7fd6',
    head: 'The High Roller Room',
    line: 'Bigger stakes, comfier chairs. Through the side door.',
  },
  {
    icon: '🥣',
    color: '#ff7aa8',
    head: 'Carrot Crunch Cereal',
    line: 'Part of a balanced breakfast. Mostly carrots.',
  },
  {
    icon: '🐌',
    color: '#5fd38d',
    head: 'Shell Shine Snail Wax',
    line: 'Go faster. Look fabulous. Win the league.',
  },
  {
    icon: '🧦',
    color: '#9f7bff',
    head: 'Lucky Socks',
    line: 'Do they help? No. Are they comfy? Yes.',
  },
  {
    icon: '🛏️',
    color: '#3fb6e8',
    head: 'Nap Time Mattresses',
    line: 'As comfy as the lounge couches. Almost.',
  },
  {
    icon: '🔴',
    color: '#e8414b',
    head: 'Spin the Wheel',
    line: 'Roulette on the main floor. Red or black?',
  },
  {
    icon: '🧸',
    color: '#ff9f3a',
    head: 'Chip Chums Plushies',
    line: 'Collect all the critters! Hugs not included.',
  },
];

/** The two ads in an ad break. */
export function adsFor(episode: number): [Ad, Ad] {
  const a = Math.floor(hash(episode * 11) * ADS.length);
  const b = (a + 1 + Math.floor(hash(episode * 19) * (ADS.length - 1))) % ADS.length;
  return [ADS[a]!, ADS[b]!];
}

export const AD_BREAK: Show = {
  title: 'Ad break',
  audio: 'ad',
  color: '#ffffff',
  seconds: 30,
  ad: true,
  draw(c, w, h, t, episode) {
    const ad = adsFor(episode)[t < 15 ? 0 : 1];
    const at = t % 15;
    c.fillStyle = ad.color;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < 8; i++) {
      c.beginPath();
      c.arc(((i * 61 + t * 30) % (w + 60)) - 30, (i * 37) % h, 22, 0, Math.PI * 2);
      c.fill();
    }
    const pop = Math.min(1, at * 2);
    emoji(c, ad.icon, w / 2, h * 0.38 + Math.sin(t * 4) * 5, 70 * pop);
    if (at > 1) caption(c, w, ad.head, h * 0.68, 22);
    if (at > 3) fitText(c, ad.line, w / 2, h - 22, w - 24, 14, INK, 'center');
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillRect(8, 8, 26, 16);
    fitText(c, 'AD', 21, 16, 24, 11, '#ffffff', 'center');
  },
};
