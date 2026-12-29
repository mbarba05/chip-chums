/**
 * The map's badges: a colored disc with a little white picture for each kind of place. Drawn
 * by hand rather than with emoji, so they're the same crisp set on every computer and at any
 * size. Each picture is drawn in a box from -12 to 12 both ways.
 */

type Ctx = CanvasRenderingContext2D;

const line = (c: Ctx, ...points: number[]) => {
  c.beginPath();
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
};
const disc = (c: Ctx, x: number, y: number, r: number) => {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
};
const box = (c: Ctx, x: number, y: number, w: number, h: number, r = 1.5) => {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
};

/** Fills and strokes are white; `cut` is the badge's own color, for details in the white. */
type Picture = (c: Ctx, cut: string) => void;

/** A car, from the front. */
const car: Picture = (c, cut) => {
  line(c, -6, -1, -3.8, -6.6, 3.8, -6.6, 6, -1);
  c.fill();
  box(c, -9, -1.6, 18, 6.6, 2);
  c.fill();
  for (const x of [-5.6, 5.6]) {
    box(c, x - 1.7, 3.5, 3.4, 4, 1);
    c.fill();
  }
  c.fillStyle = cut;
  line(c, -4.2, -1.6, -2.8, -5, 2.8, -5, 4.2, -1.6);
  c.fill();
  for (const x of [-6, 6]) {
    disc(c, x, 1.6, 1.4);
    c.fill();
  }
};

/** By the place's icon (see LANDMARKS). */
const BADGES: Record<string, { color: string; draw: Picture }> = {
  // The casino: a poker chip.
  '🎰': {
    color: '#a12fd0',
    draw(c, cut) {
      disc(c, 0, 0, 9.5);
      c.fill();
      c.fillStyle = cut;
      for (let i = 0; i < 6; i++) {
        c.save();
        c.rotate((i / 6) * Math.PI * 2);
        c.fillRect(-1.7, -10, 3.4, 4);
        c.restore();
      }
      disc(c, 0, 0, 4.9);
      c.fill();
      c.fillStyle = '#ffffff';
      line(c, 0, -3.4, 3, 0, 0, 3.4, -3, 0);
      c.fill();
    },
  },
  // Chip Downs: a horseshoe.
  '🏇': {
    color: '#b8652a',
    draw(c) {
      c.lineWidth = 4;
      c.lineCap = 'butt';
      c.beginPath();
      c.moveTo(-4.6, 9);
      c.bezierCurveTo(-11, -2, -7, -8.5, 0, -8.5);
      c.bezierCurveTo(7, -8.5, 11, -2, 4.6, 9);
      c.stroke();
    },
  },
  '🎟️': {
    color: '#b8652a',
    draw(c, cut) {
      c.rotate(-0.35);
      box(c, -9.5, -5.5, 19, 11, 2);
      c.fill();
      c.fillStyle = cut;
      for (const y of [-5.5, 5.5]) {
        disc(c, 3, y, 1.8);
        c.fill();
      }
      for (const y of [-2.4, 0, 2.4]) c.fillRect(2.5, y - 0.6, 1, 1.2);
    },
  },
  // The speedway: a checkered flag.
  '🏁': {
    color: '#e0353f',
    draw(c, cut) {
      c.fillRect(-8, -9.5, 2.2, 19);
      c.fillRect(-5.8, -8.5, 14, 10.4);
      c.fillStyle = cut;
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 3; j++)
          if ((i + j) % 2) c.fillRect(-5.8 + i * 3.5, -8.5 + j * 3.47, 3.5, 3.47);
    },
  },
  '🌳': {
    color: '#2f9a4f',
    draw(c) {
      c.fillRect(-1.4, 2, 2.8, 8);
      for (const [x, y, r] of [
        [0, -4.5, 5.4],
        [-4.4, 0, 4.4],
        [4.4, 0, 4.4],
      ] as const) {
        disc(c, x, y, r);
        c.fill();
      }
    },
  },
  // The beach: a sunshade in the sand.
  '🏖️': {
    color: '#d9a03a',
    draw(c) {
      c.rotate(0.35);
      c.beginPath();
      c.arc(0, -1, 9, Math.PI, 0);
      c.fill();
      box(c, -0.9, -2, 1.8, 11, 0.9);
      c.fill();
      c.rotate(-0.35);
      box(c, -10, 8, 20, 2.4, 1.2);
      c.fill();
    },
  },
  // The pier's big wheel.
  '🎡': {
    color: '#d9668a',
    draw(c) {
      c.lineWidth = 1.8;
      disc(c, 0, -1.5, 7.5);
      c.stroke();
      line(c, -5.5, 10, 0, -1.5, 5.5, 10);
      c.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        disc(c, Math.sin(a) * 7.5, -1.5 + Math.cos(a) * 7.5, 2);
        c.fill();
      }
    },
  },
  // Boats at the pier, and anyone out in one.
  '🚤': {
    color: '#1f7f9c',
    draw(c) {
      line(c, -10, 0, 10.5, -2, 6, 5, -8, 5);
      c.fill();
      line(c, -3, -1.6, 0.5, -6.5, 2.4, -6.5, 3.6, -2.2);
      c.fill();
      c.lineWidth = 1.6;
      line(c, -10, 8.4, -5, 7.2, 0, 8.4, 5, 7.2, 10, 8.4);
      c.stroke();
    },
  },
  // Chip Freight: containers, stacked.
  '📦': {
    color: '#8a6a48',
    draw(c, cut) {
      for (const [x, y] of [
        [-9.6, 1],
        [0.6, 1],
        [-4.5, -6.6],
      ] as const) {
        c.fillStyle = '#ffffff';
        box(c, x, y, 9, 6.6, 0.8);
        c.fill();
        c.fillStyle = cut;
        for (const k of [2.4, 4.4, 6.4]) c.fillRect(x + k - 0.4, y + 1.2, 0.8, 4.2);
      }
    },
  },
  // The airfield, and anyone flying: a plane from above.
  '✈️': {
    color: '#2f7fc4',
    draw(c) {
      c.rotate(0.6);
      box(c, -1.7, -10, 3.4, 19, 1.7);
      c.fill();
      line(c, -10, 2, 0, -4.5, 10, 2, 10, 4, 0, 1, -10, 4);
      c.fill();
      line(c, -4.2, 9, 0, 5.4, 4.2, 9);
      c.fill();
    },
  },
  // Downtown: three towers.
  '🏙️': {
    color: '#5a62a8',
    draw(c, cut) {
      c.fillRect(-9.5, -2, 5.6, 10.5);
      c.fillRect(-3, -9.5, 6, 18);
      c.fillRect(3.9, -5, 5.6, 13.5);
      c.fillStyle = cut;
      for (const [x, y] of [
        [-1.6, -7],
        [-1.6, -3],
        [-1.6, 1],
        [-7.6, 1],
        [5.8, -2],
        [5.8, 2],
      ] as const)
        c.fillRect(x, y, 1.8, 2);
    },
  },
  '🎯': {
    color: '#d9522b',
    draw(c) {
      c.lineWidth = 2.2;
      disc(c, 0, 0, 7);
      c.stroke();
      disc(c, 0, 0, 2.2);
      c.fill();
      for (const a of [0, 1, 2, 3]) {
        c.save();
        c.rotate((a * Math.PI) / 2);
        c.fillRect(-1.1, -10.5, 2.2, 5);
        c.restore();
      }
    },
  },
  // Paintball: a splat.
  '🚧': {
    color: '#e0408f',
    draw(c) {
      c.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const r = 6.2 + 2.9 * Math.sin(a * 7 + 0.6) * (0.7 + 0.3 * Math.sin(a * 2));
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.fill();
      disc(c, 9, -7.5, 1.7);
      c.fill();
    },
  },
  // The post office: an envelope.
  '📮': {
    color: '#2f6fd0',
    draw(c, cut) {
      box(c, -9.5, -6.5, 19, 13, 2);
      c.fill();
      c.strokeStyle = cut;
      c.lineWidth = 1.8;
      line(c, -8.6, -5, 0, 1.6, 8.6, -5);
      c.stroke();
    },
  },
  '🚗': { color: '#1c8fc4', draw: car },
  // Your own car, and someone else out driving theirs.
  '🚙': { color: '#d98a00', draw: car },
  '🚘': { color: '#4a55d8', draw: car },
  // Police after somebody: red, then blue (see minimap.ts).
  '🚓': { color: '#1f4be0', draw: car },
  '🚨': { color: '#e0202c', draw: car },
  // The mod shop: a wrench.
  '🔧': {
    color: '#5b4a8a',
    draw(c, cut) {
      c.rotate(Math.PI / 4);
      box(c, -1.9, -4, 3.8, 14, 1.9);
      c.fill();
      disc(c, 0, -5.4, 5);
      c.fill();
      c.fillStyle = cut;
      c.fillRect(-1.8, -11, 3.6, 6);
    },
  },
  '🅿️': {
    color: '#2f6fd0',
    draw(c) {
      c.lineWidth = 3.4;
      c.lineCap = 'butt';
      c.beginPath();
      c.moveTo(-3.6, 8.6);
      c.lineTo(-3.6, -6.6);
      c.lineTo(1, -6.6);
      c.arc(1, -2.2, 4.4, -Math.PI / 2, Math.PI / 2);
      c.lineTo(-3.6, 2.2);
      c.stroke();
    },
  },
  '📋': {
    color: '#c78a16',
    draw(c, cut) {
      box(c, -6.8, -7.6, 13.6, 17, 1.8);
      c.fill();
      box(c, -3, -10, 6, 4, 1.4);
      c.fill();
      c.fillStyle = cut;
      for (const y of [-3, 0.8, 4.6]) c.fillRect(-4, y, 8, 1.7);
    },
  },
  '✂️': {
    color: '#1ea59b',
    draw(c) {
      c.lineWidth = 2.4;
      for (const s of [-1, 1]) {
        line(c, -5.4 * s, -9, 2.6 * s, 3.6);
        c.stroke();
        disc(c, 4.4 * s, 6.4, 2.7);
        c.stroke();
      }
    },
  },
  '🛒': {
    color: '#2f9a4f',
    draw(c) {
      c.lineWidth = 2;
      line(c, -10, -7.5, -7, -7.5, -4.4, 3.4, 6.6, 3.4);
      c.stroke();
      line(c, -6.4, -5, 9.5, -5, 7, 1.4, -4.9, 1.4);
      c.fill();
      for (const x of [-3, 5.4]) {
        disc(c, x, 7.2, 1.9);
        c.fill();
      }
    },
  },
  '👕': {
    color: '#7b4bd1',
    draw(c) {
      line(c, -4, -8, -10, -4.6, -7.6, 0, -5.2, -1, -5.2, 8.6, 5.2, 8.6, 5.2, -1, 7.6, 0, 10, -4.6);
      c.lineTo(4, -8);
      c.quadraticCurveTo(0, -4, -4, -8);
      c.fill();
    },
  },
  // Your house.
  '🏠': {
    color: '#e0662f',
    draw(c, cut) {
      line(c, 0, -9.5, 10, -0.5, 7, -0.5, 7, 8.5, -7, 8.5, -7, -0.5, -10, -0.5);
      c.fill();
      c.fillStyle = cut;
      box(c, -2.2, 2, 4.4, 6.5, 0.8);
      c.fill();
    },
  },
  '🏦': {
    color: '#a87a1c',
    draw(c) {
      line(c, 0, -9.5, 9.5, -4, -9.5, -4);
      c.fill();
      for (const x of [-6.2, -2, 2.2, 6.4]) c.fillRect(x - 1.3, -2.6, 2.4, 7.8);
      c.fillRect(-9.5, 6.2, 19, 2.8);
    },
  },
  // Slick's shades.
  '🕶️': {
    color: '#3a3f55',
    draw(c) {
      c.lineWidth = 2;
      line(c, -10, -3.6, 10, -3.6);
      c.stroke();
      for (const s of [-1, 1]) {
        box(c, s * 5 - 4, -3.6, 8, 7.4, 3);
        c.fill();
      }
    },
  },
  '💪': {
    color: '#d9344a',
    draw(c) {
      c.rotate(-0.6);
      c.fillRect(-6, -1.4, 12, 2.8);
      for (const s of [-1, 1]) {
        box(c, s * 5.6 - 1.6, -6.2, 3.2, 12.4, 1.2);
        c.fill();
        box(c, s * 8.8 - 1.2, -4, 2.4, 8, 1);
        c.fill();
      }
    },
  },
};
const PLAIN: { color: string; draw: Picture } = {
  color: '#6b6580',
  draw(c) {
    disc(c, 0, 0, 4);
    c.fill();
  },
};

/** A place's badge, `r` pixels in radius, with its middle at (x, y). */
export function badge(c: Ctx, icon: string, x: number, y: number, r: number, hot = false): void {
  const { color, draw } = BADGES[icon] ?? PLAIN;
  c.save();
  c.translate(x, y);
  // A soft shadow under it, the disc in a white ring, a little lighter at the top.
  c.shadowColor = 'rgba(0, 0, 0, 0.45)';
  c.shadowBlur = r * 0.35;
  c.shadowOffsetY = r * 0.14;
  disc(c, 0, 0, r);
  c.fillStyle = hot ? '#ffd84d' : '#ffffff';
  c.fill();
  c.shadowColor = 'transparent';
  disc(c, 0, 0, r * 0.86);
  c.fillStyle = color;
  c.fill();
  const shine = c.createLinearGradient(0, -r, 0, r);
  shine.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
  shine.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
  c.fillStyle = shine;
  c.fill();
  c.scale(r / 17, r / 17);
  c.fillStyle = c.strokeStyle = '#ffffff';
  c.lineJoin = c.lineCap = 'round';
  draw(c, color);
  c.restore();
}

/** Which badges are drawn (for the test that every place has one). */
export const hasBadge = (icon: string) => icon in BADGES;

/** You on the map: a white-edged arrowhead at (x, y), pointing at `angle` (radians). */
export function youMark(c: Ctx, x: number, y: number, angle: number, size = 1): void {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size, size);
  c.beginPath();
  c.moveTo(11, 0);
  c.quadraticCurveTo(0, -4, -8.5, -8.5);
  c.quadraticCurveTo(-4.5, 0, -8.5, 8.5);
  c.quadraticCurveTo(0, 4, 11, 0);
  c.closePath();
  c.shadowColor = 'rgba(0, 0, 0, 0.5)';
  c.shadowBlur = 5;
  c.lineJoin = 'round';
  c.lineWidth = 4.5;
  c.strokeStyle = '#ffffff';
  c.stroke();
  c.shadowColor = 'transparent';
  c.fillStyle = '#ff3d97';
  c.fill();
  c.restore();
}

/** What you can see from here: a fading cone out along `angle`. */
export function viewCone(c: Ctx, x: number, y: number, angle: number, reach: number): void {
  const glow = c.createRadialGradient(x, y, 4, x, y, reach);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  c.beginPath();
  c.moveTo(x, y);
  c.arc(x, y, reach, angle - 0.52, angle + 0.52);
  c.closePath();
  c.fillStyle = glow;
  c.fill();
}

/** The waypoint's color, and its way's. */
const WAY = '#a855ff';

/** The way to the waypoint, through these points: a bright line in a dark casing. */
export function wayLine(
  c: Ctx,
  points: ReadonlyArray<{ px: number; py: number }>,
  width: number,
): void {
  if (points.length < 2) return;
  c.save();
  c.lineJoin = c.lineCap = 'round';
  for (const [color, wide] of [
    ['rgba(30, 10, 54, 0.75)', width * 1.6],
    [WAY, width],
    ['rgba(233, 208, 255, 0.55)', width * 0.3],
  ] as const) {
    c.beginPath();
    for (const { px, py } of points) c.lineTo(px, py);
    c.lineWidth = wide;
    c.strokeStyle = color;
    c.stroke();
  }
  c.restore();
}

/** Where you're headed: a bright diamond on a disc, with a slow ripple out from it. */
export function waypointMark(c: Ctx, x: number, y: number, r: number, time: number): void {
  c.save();
  c.translate(x, y);
  const k = (time * 0.7) % 1;
  disc(c, 0, 0, r * (1 + k * 0.9));
  c.lineWidth = 2;
  c.strokeStyle = `rgba(200, 140, 255, ${0.8 * (1 - k)})`;
  c.stroke();
  c.shadowColor = 'rgba(0, 0, 0, 0.5)';
  c.shadowBlur = 5;
  disc(c, 0, 0, r);
  c.fillStyle = '#ffffff';
  c.fill();
  c.shadowColor = 'transparent';
  disc(c, 0, 0, r * 0.82);
  c.fillStyle = WAY;
  c.fill();
  const d = r * 0.46;
  line(c, 0, -d, d, 0, 0, d, -d, 0);
  c.closePath();
  c.fillStyle = '#ffffff';
  c.fill();
  c.restore();
}
