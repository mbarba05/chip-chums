/**
 * The sportsbook's odds feed: NFL games, moneyline prices and final scores from The Odds API
 * (the-odds-api.com). Its free plan allows about 500 credits a month: the odds cost 1 credit
 * a fetch (one market, one region) and the scores 2, so the sportsbook fetches sparingly
 * (see sportsbook.ts) and keeps what it fetched.
 *
 * Nothing here imports a Node built-in: it runs on Cloudflare too, with the platform's fetch.
 */
import { validPrice, type GameResult, type SportsGame } from '@chip-chums/shared';

export interface OddsFeed {
  /** Games still to come, with prices. `remaining` is the feed's allowance left, if it says. */
  odds(): Promise<{ games: SportsGame[]; remaining: number | null }>;
  /** Games finished in the last few days (only those finished). */
  scores(): Promise<{
    results: Array<{ id: string; result: GameResult }>;
    remaining: number | null;
  }>;
}

const BASE = 'https://api.the-odds-api.com/v4/sports/americanfootball_nfl';
/** The books whose prices we use, best known first; any other book if none of these. */
const BOOKS = ['draftkings', 'fanduel', 'betmgm', 'williamhill_us', 'betrivers'];

type Fetch = (url: string) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}>;

export function oddsApiFeed(apiKey: string, fetchFn: Fetch = (url) => fetch(url)): OddsFeed {
  const get = async (path: string, query: string) => {
    const response = await fetchFn(`${BASE}/${path}?apiKey=${encodeURIComponent(apiKey)}&${query}`);
    // The key is in the URL: never put the URL in an error.
    if (!response.ok) throw new Error(`odds feed: ${path} answered ${response.status}`);
    const left = Number(response.headers.get('x-requests-remaining'));
    return {
      body: await response.json(),
      remaining:
        response.headers.get('x-requests-remaining') !== null && Number.isFinite(left)
          ? left
          : null,
    };
  };
  return {
    async odds() {
      const { body, remaining } = await get('odds', 'regions=us&markets=h2h&oddsFormat=american');
      return { games: parseOdds(body), remaining };
    },
    async scores() {
      const { body, remaining } = await get('scores', 'daysFrom=3');
      return { results: parseScores(body), remaining };
    },
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const text = (v: unknown): string | null =>
  typeof v === 'string' && v.length > 0 && v.length <= 80 ? v : null;

/** The feed's odds, as games on the board. Anything malformed is left out. */
export function parseOdds(body: unknown): SportsGame[] {
  if (!Array.isArray(body)) return [];
  const games: SportsGame[] = [];
  for (const g of body) {
    if (!isObject(g)) continue;
    const id = text(g.id);
    const home = text(g.home_team);
    const away = text(g.away_team);
    const start = Date.parse(String(g.commence_time));
    if (!id || !home || !away || !Number.isFinite(start) || !Array.isArray(g.bookmakers)) continue;
    const books = g.bookmakers.filter(isObject);
    const rank = (key: unknown) => {
      const i = BOOKS.indexOf(String(key));
      return i < 0 ? BOOKS.length : i;
    };
    books.sort((a, b) => rank(a.key) - rank(b.key));
    for (const book of books) {
      const market = Array.isArray(book.markets)
        ? book.markets.find((m) => isObject(m) && m.key === 'h2h')
        : undefined;
      if (!isObject(market) || !Array.isArray(market.outcomes)) continue;
      const outcomes: unknown[] = market.outcomes;
      const price = (team: string) => {
        const o = outcomes.find((x: unknown) => isObject(x) && x.name === team);
        return isObject(o) && typeof o.price === 'number' ? o.price : NaN;
      };
      const homePrice = price(home);
      const awayPrice = price(away);
      if (!validPrice(homePrice) || !validPrice(awayPrice)) continue;
      games.push({
        id,
        home,
        away,
        start,
        homePrice,
        awayPrice,
        book: text(book.title) ?? String(book.key),
      });
      break;
    }
  }
  return games.sort((a, b) => a.start - b.start);
}

/** The feed's scores: the finished games' final scores. */
export function parseScores(body: unknown): Array<{ id: string; result: GameResult }> {
  if (!Array.isArray(body)) return [];
  const out: Array<{ id: string; result: GameResult }> = [];
  for (const g of body) {
    if (!isObject(g) || g.completed !== true || !Array.isArray(g.scores)) continue;
    const id = text(g.id);
    const score = (team: unknown) => {
      const s = (g.scores as unknown[]).find((x) => isObject(x) && x.name === team);
      const n = isObject(s) ? Number(s.score) : NaN;
      return Number.isInteger(n) && n >= 0 ? n : null;
    };
    const home = score(g.home_team);
    const away = score(g.away_team);
    if (!id || home === null || away === null) continue;
    out.push({ id, result: { home, away } });
  }
  return out;
}
