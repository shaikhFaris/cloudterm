type Point = [number, number];
type Faces = { top: string; left: string; right: string };
type Project = (x: number, y: number, z: number) => Point;

export const labSceneSize = { width: 720, height: 218 };

const stages = [
  { origin: [120, 147], accent: '#a9492e', top: '#f6dfcd', left: '#cf8d72', right: '#e8ac8e' },
  { origin: [360, 134], accent: '#6654a0', top: '#e8e2f6', left: '#9b89bf', right: '#b6a8d6' },
  { origin: [600, 147], accent: '#327259', top: '#dfefe1', left: '#7ea98d', right: '#99c5a7' },
] as const;

const seats = [[-22, 36], [7, 15], [37, 12], [14, 39], [43, 32]] as const;
const floor = 16;

function polygon(ctx: CanvasRenderingContext2D, fill: string, points: Point[]) {
  ctx.beginPath();
  for (const [i, [x, y]] of points.entries()) {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function box(ctx: CanvasRenderingContext2D, p: Project, x: number, y: number, z: number,
  width: number, depth: number, height: number, faces: Faces) {
  const back = p(x, y, z + height);
  const east = p(x + width, y, z + height);
  const front = p(x + width, y + depth, z + height);
  const west = p(x, y + depth, z + height);
  const bottom = p(x + width, y + depth, z);
  polygon(ctx, faces.left, [west, front, bottom, p(x, y + depth, z)]);
  polygon(ctx, faces.right, [front, east, p(x + width, y, z), bottom]);
  polygon(ctx, faces.top, [back, east, front, west]);
}

function line(ctx: CanvasRenderingContext2D, start: Point, end: Point, color: string, width = 1) {
  ctx.beginPath();
  ctx.moveTo(...start);
  ctx.lineTo(...end);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function oval(ctx: CanvasRenderingContext2D, point: Point, width: number, height: number, color: string) {
  ctx.beginPath();
  ctx.ellipse(...point, width, height, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawPerson(ctx: CanvasRenderingContext2D, p: Project, x: number, y: number, accent: string, lift: number, i: number) {
  const skin = ['#bd7655', '#eeb78e', '#a66147'][i % 3] ?? '#bd7655';
  oval(ctx, p(x, y, floor), 8, 3.5, '#322c2728');
  const legs = { top: '#535462', left: '#363742', right: '#454653' };
  box(ctx, p, x - 4, y - 3, floor + lift, 3, 6, 7, legs);
  box(ctx, p, x + 1, y - 3, floor + lift, 3, 6, 7, legs);
  box(ctx, p, x - 5, y - 4, floor + 7 + lift, 10, 8, 9, { top: '#f9f1df', left: accent, right: '#555766' });
  const [headX, headY] = p(x, y, floor + 21 + lift);
  oval(ctx, [headX, headY], 5, 5.4, skin);
  oval(ctx, [headX - 0.5, headY - 2.8], 4.7, 2.8, '#34313a');
  oval(ctx, [headX + 1.7, headY + 0.5], 0.65, 0.65, '#402c2b');
}

function drawPlatform(ctx: CanvasRenderingContext2D, p: Project, faces: Faces) {
  oval(ctx, p(0, 0, -11), 94, 32, '#342b2110');
  box(ctx, p, -61, -49, 0, 122, 98, 4, { top: faces.top, left: '#65545b', right: '#85716e' });
  box(ctx, p, -61, -49, 4, 122, 98, 12, faces);
  for (let x = -41; x < 61; x += 20) line(ctx, p(x, -49, floor), p(x, 49, floor), '#ffffff57');
  for (let y = -29; y < 49; y += 20) line(ctx, p(-61, y, floor), p(61, y, floor), '#ffffff57');
  line(ctx, p(-61, 49, floor), p(61, 49, floor), '#ffffffb0');
  line(ctx, p(61, 49, floor), p(61, -49, floor), '#ffffffb0');
  for (const x of [-42, -29, -16]) line(ctx, p(x, 49, 9), p(x + 6, 49, 9), '#ffffff75', 1.5);
}

function drawQueue(ctx: CanvasRenderingContext2D, p: Project) {
  box(ctx, p, -43, -30, floor, 29, 21, 32, { top: '#fff6e8', left: '#dba187', right: '#ab6455' });
  polygon(ctx, '#572f39', [p(-39, -9, 42), p(-19, -9, 42), p(-19, -9, 31), p(-39, -9, 31)]);
  line(ctx, p(-36, -9, 37), p(-25, -9, 37), '#ffd0b1', 2);
  line(ctx, p(-36, -9, 34), p(-29, -9, 34), '#f19774', 1.2);
  for (let x = -4; x <= 44; x += 8) oval(ctx, p(x, 1, floor), 1.8, 1, '#ae5d436f');
  for (const x of [-6, 43]) {
    box(ctx, p, x, -1, floor, 4, 4, 9, { top: '#fff6e8', left: '#b45c46', right: '#814337' });
  }
  line(ctx, p(-4, 1, 24), p(45, 1, 24), '#a9492e', 1.8);
}

function drawPending(ctx: CanvasRenderingContext2D, p: Project, light: number) {
  box(ctx, p, -36, -32, floor, 36, 25, 48, { top: '#b6a7d8', left: '#5a4c81', right: '#424363' });
  for (let height = 29; height <= 53; height += 8) {
    line(ctx, p(-31, -7, height), p(-4, -7, height), '#33314b', 3.9);
    line(ctx, p(-28, -7, height), p(-17, -7, height), '#c3b1f0', 1);
    oval(ctx, p(-9, -7, height), 1.45, 1.15, `rgba(225, 208, 255, ${light})`);
  }
  box(ctx, p, 5, -27, floor, 15, 18, 24, { top: '#fff4e5', left: '#a390c5', right: '#726595' });
  line(ctx, p(9, -9, 33), p(16, -9, 33), '#5f4d8e', 1.4);
  for (const x of [-24, -15, -6, 3, 12, 21, 30]) oval(ctx, p(x, 1, floor), 1.3, 0.8, '#70529a7f');
}

function drawRunning(ctx: CanvasRenderingContext2D, p: Project, light: number) {
  box(ctx, p, -42, -37, floor, 58, 29, 18, { top: '#fbf6dc', left: '#8abda1', right: '#538674' });
  for (const x of [-38, -10]) {
    box(ctx, p, x + 8, -27, 34, 4, 6, 8, { top: '#587f6d', left: '#3a6658', right: '#2d4d43' });
    box(ctx, p, x, -29, 42, 21, 4, 16, { top: '#588c77', left: '#254539', right: '#356252' });
    line(ctx, p(x + 4, -25, 53), p(x + 14, -25, 53), '#b9f3c8', 1.5);
    line(ctx, p(x + 4, -25, 49), p(x + 10, -25, 49), '#7bd19e', 1.1);
    oval(ctx, p(x + 16, -25, 48), 1.1, 1, `rgba(202, 255, 207, ${light})`);
    box(ctx, p, x + 1, -18, 34, 18, 6, 1, { top: '#81a797', left: '#598273', right: '#466a5f' });
  }
  box(ctx, p, 30, -24, floor, 12, 12, 12, { top: '#e0f0c5', left: '#7ba58c', right: '#597e6e' });
  line(ctx, p(35, -17, 28), p(35, -17, 42), '#327259', 1.4);
  oval(ctx, p(32, -17, 40), 5, 3.1, '#438e66');
  oval(ctx, p(38, -17, 45), 4.6, 3.1, '#66a77b');
}

function drawConnection(ctx: CanvasRenderingContext2D, start: Point, end: Point, accent: string, progress?: number) {
  const [x1, y1] = start;
  const [x2, y2] = end;
  ctx.setLineDash([3, 4]);
  line(ctx, start, end, '#74666b65', 1.35);
  ctx.setLineDash([]);
  line(ctx, [x2 - 5, y2 - 3], end, '#74666b65', 1.35);
  line(ctx, [x2 - 5, y2 + 3], end, '#74666b65', 1.35);
  if (progress !== undefined) {
    const position: Point = [x1 + (x2 - x1) * progress, y1 + (y2 - y1) * progress];
    oval(ctx, position, 5, 5, `${accent}26`);
    oval(ctx, position, 2.4, 2.4, accent);
  }
}

export function drawLabActivity(ctx: CanvasRenderingContext2D, counts: readonly (number | null)[], time: number, motion: boolean) {
  ctx.clearRect(0, 0, labSceneSize.width, labSceneSize.height);
  ctx.lineCap = 'round';
  const fraction = (time * 0.39) % 1;
  drawConnection(ctx, [217, 145], [263, 132], stages[0].accent,
    motion && (counts[0] ?? 0) > 0 ? fraction : undefined);
  drawConnection(ctx, [457, 132], [503, 145], stages[1].accent,
    motion && (counts[1] ?? 0) > 0 ? (fraction + 0.35) % 1 : undefined);

  for (const [i, stage] of stages.entries()) {
    const [originX, originY] = stage.origin;
    const p: Project = (x, y, z) => [originX + (x - y) * 0.866, originY + (x + y) * 0.5 - z];
    const visible = Math.min(counts[i] ?? 0, seats.length);
    const light = motion && visible ? 0.6 + 0.4 * Math.sin(time * 4 - i) : 0.65;
    drawPlatform(ctx, p, stage);
    if (i === 0) drawQueue(ctx, p);
    else if (i === 1) drawPending(ctx, p, light);
    else drawRunning(ctx, p, light);

    for (const [j, [x, y]] of seats.slice(0, visible).entries()) {
      const lift = motion ? Math.sin(time * (3.2 + i * 0.25) + j * 1.4) * 1.15 : 0;
      drawPerson(ctx, p, x, y, stage.accent, lift, j);
    }
  }
}
