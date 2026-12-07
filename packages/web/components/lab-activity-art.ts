type Point = [number, number];
type Faces = { top: string; left: string; right: string };
type Project = (x: number, y: number, z: number) => Point;

export const labSceneSize = { width: 720, height: 212 };

const floor = 14;
const deck = { top: '#eaeaea', left: '#545454', right: '#313131' };
const rail = { top: '#dedede', left: '#5c5c5c', right: '#2b2b2b' };
const casing = { top: '#555555', left: '#303030', right: '#191919' };
const podShell = { top: '#dcdcdc', left: '#a6a6a6', right: '#444444' };
const podLid = { top: '#ffffff', left: '#d4d4d4', right: '#979797' };
const queueSlots = [-48, -28, -8, 12, 32];

// Back-to-front order keeps foreground pods from drawing behind the ones to their rear.
const podSlots = [[-46, -34], [-13, -34], [-46, 1], [20, -34], [-13, 1], [20, 1]] as const;

function projection(originX: number, originY: number): Project {
  return (x, y, z) => [originX + (x - y) * 0.866, originY + (x + y) * 0.5 - z];
}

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
  const westBase = p(x, y + depth, z);
  const eastBase = p(x + width, y, z);
  polygon(ctx, faces.left, [west, front, bottom, westBase]);
  polygon(ctx, faces.right, [front, east, eastBase, bottom]);
  polygon(ctx, faces.top, [back, east, front, west]);

  ctx.beginPath();
  ctx.moveTo(...back);
  for (const edge of [east, eastBase, bottom, westBase, west]) ctx.lineTo(...edge);
  ctx.closePath();
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = '#242424';
  ctx.stroke();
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

function drawPlatform(ctx: CanvasRenderingContext2D, p: Project) {
  oval(ctx, p(0, 0, -8), 89, 29, '#00000024');
  box(ctx, p, -58, -44, 0, 116, 88, 4, casing);
  box(ctx, p, -58, -44, 4, 116, 88, 10, deck);
  for (let x = -38; x < 58; x += 20) line(ctx, p(x, -44, floor), p(x, 44, floor), '#44444436');
  for (let y = -24; y < 44; y += 20) line(ctx, p(-58, y, floor), p(58, y, floor), '#44444436');
  line(ctx, p(-58, 44, floor), p(58, 44, floor), '#313131');
  line(ctx, p(58, 44, floor), p(58, -44, floor), '#313131');
  for (const x of [-45, -35, -25]) line(ctx, p(x, 44, 9), p(x + 4, 44, 9), '#d1d1d1', 1.5);
}

function drawQueue(ctx: CanvasRenderingContext2D, p: Project, count: number, phase?: number) {
  const lane = floor + 4;
  box(ctx, p, -53, -14, floor, 104, 28, 4, { top: '#424242', left: '#303030', right: '#1f1f1f' });
  box(ctx, p, -54, -16, lane, 107, 3, 3, rail);

  for (let x = -49; x <= 49; x += 7) {
    line(ctx, p(x, -12, lane), p(x, 12, lane), '#959595');
  }

  // Tickets queue at the output end in one lane.
  const first = Math.max(0, queueSlots.length - count);
  for (const [i, slot] of queueSlots.entries()) {
    if (i < first) continue;
    const x = slot + (phase === undefined ? 0 : Math.sin(phase * Math.PI * 2 - i * 0.42) * 1.6);
    const head = i === queueSlots.length - 1;
    const ticket = head ? podLid : { top: '#eeeeee', left: '#bcbcbc', right: '#979797' };
    box(ctx, p, x, -9, lane + 0.5, 14, 18, 4, ticket);
    line(ctx, p(x + 3, -3, lane + 4.5), p(x + 10, -3, lane + 4.5), '#575757', 1.45);
    line(ctx, p(x + 3, 2, lane + 4.5), p(x + 8, 2, lane + 4.5), '#858585', 1.15);
  }

  box(ctx, p, -54, 13, lane, 107, 3, 3, rail);
  for (const x of [-31, -12, 7, 26, 45]) {
    line(ctx, p(x - 3, 21, floor), p(x + 1, 25, floor), '#333333', 1.7);
    line(ctx, p(x + 1, 25, floor), p(x - 3, 29, floor), '#333333', 1.7);
  }
}

function drawPodPad(ctx: CanvasRenderingContext2D, p: Project, x: number, y: number) {
  box(ctx, p, x - 3, y - 3, floor, 31, 30, 2, { top: '#cdcdcd', left: '#696969', right: '#4d4d4d' });
  const z = floor + 2;
  line(ctx, p(x, y + 23, z), p(x + 24, y + 23, z), '#6a6a6a');
  line(ctx, p(x + 24, y + 23, z), p(x + 24, y, z), '#6a6a6a');
  line(ctx, p(x + 8, y + 11, z), p(x + 16, y + 11, z), '#575757', 1.4);
}

function drawEmptyPod(ctx: CanvasRenderingContext2D, p: Project, x: number, y: number) {
  const z = floor + 25;
  const corners = [[x, y], [x + 24, y], [x + 24, y + 23], [x, y + 23]] as const;
  const outline = '#4c4c4c';
  ctx.setLineDash([2, 3]);
  for (const [i, point] of corners.entries()) {
    const next = corners[(i + 1) % corners.length] ?? corners[0];
    line(ctx, p(...point, z), p(...next, z), outline);
    if (i > 0) line(ctx, p(...point, z), p(...point, floor + 2), outline);
  }
  ctx.setLineDash([]);
}

function drawPod(ctx: CanvasRenderingContext2D, p: Project, x: number, y: number, lift: number, light: number) {
  const z = floor + 2;
  box(ctx, p, x, y, z, 24, 23, 3, casing);
  box(ctx, p, x + 1, y + 1, z + 3, 22, 21, 17, podShell);
  line(ctx, p(x + 5, y + 22, z + 12), p(x + 18, y + 22, z + 12), '#4f4f4f', 2.8);
  oval(ctx, p(x + 7, y + 22, z + 12), 1.1, 1, `rgba(255, 255, 255, ${light})`);
  for (const vent of [4, 8, 12]) {
    line(ctx, p(x + 23, y + vent, z + 7), p(x + 23, y + vent, z + 12), '#a8a8a8', 1.3);
  }
  if (lift > 1) {
    ctx.setLineDash([2, 3]);
    line(ctx, p(x, y + 23, z + 20), p(x, y + 23, z + 20 + lift), '#616161');
    line(ctx, p(x + 24, y + 23, z + 20), p(x + 24, y + 23, z + 20 + lift), '#616161');
    ctx.setLineDash([]);
  }
  box(ctx, p, x, y, z + 20 + lift, 24, 23, 3, podLid);
  line(ctx, p(x + 5, y + 7, z + 23 + lift), p(x + 18, y + 7, z + 23 + lift), '#adadad', 1.4);
}

function drawWorker(ctx: CanvasRenderingContext2D, p: Project, active: boolean, phase?: number) {
  box(ctx, p, -43, -30, floor, 34, 27, 54, casing);
  for (let i = 0; i < 4; i++) {
    const z = floor + 10 + i * 10;
    line(ctx, p(-37, -3, z), p(-15, -3, z), '#171717', 5.4);
    line(ctx, p(-33, -3, z), p(-24, -3, z), '#c8c8c8', 1.4);
    const light = phase === undefined ? 0.8 : 0.79 + 0.18 * Math.sin(phase * Math.PI * 2 - i * 0.9);
    oval(ctx, p(-18, -3, z), 1.5, 1.35, `rgba(255, 255, 255, ${light})`);
  }
  line(ctx, p(-37, -22, floor + 54), p(-17, -22, floor + 54), '#b5b5b5', 1.6);

  drawPodPad(ctx, p, 17, 2);
  ctx.setLineDash([3, 3]);
  line(ctx, p(-7, 9, floor + 3), p(15, 9, floor + 3), '#646464', 1.5);
  ctx.setLineDash([]);
  if (active && phase !== undefined) oval(ctx, p(-7 + 22 * phase, 9, floor + 3), 2.1, 2.1, '#383838');
  if (active) {
    const lift = phase === undefined ? 11 : 2 + 18 * Math.cos(phase * Math.PI) ** 2;
    drawPod(ctx, p, 17, 2, lift, 0.65);
  } else {
    drawEmptyPod(ctx, p, 17, 2);
  }
}

function drawRunning(ctx: CanvasRenderingContext2D, p: Project, count: number, phase?: number) {
  for (const [i, [x, y]] of podSlots.entries()) {
    drawPodPad(ctx, p, x, y);
    if (i < count) {
      const light = phase === undefined ? 0.87 : 0.76 + 0.2 * Math.sin(phase * Math.PI * 2 + i * 1.5);
      drawPod(ctx, p, x, y, 0, light);
    }
  }
}

function drawConnection(ctx: CanvasRenderingContext2D, start: Point, end: Point, progress?: number) {
  const [x1, y1] = start;
  const [x2, y2] = end;
  ctx.setLineDash([3, 4]);
  line(ctx, start, end, '#424242', 1.35);
  ctx.setLineDash([]);
  line(ctx, [x2 - 5, y2 - 3], end, '#424242', 1.35);
  line(ctx, [x2 - 5, y2 + 3], end, '#424242', 1.35);
  if (progress !== undefined) {
    const position: Point = [x1 + (x2 - x1) * progress, y1 + (y2 - y1) * progress];
    oval(ctx, position, 5, 5, '#3b3b3b26');
    oval(ctx, position, 2.4, 2.4, '#3b3b3b');
  }
}

export function drawLabActivity(ctx: CanvasRenderingContext2D, counts: readonly (number | null)[], time: number, motion: boolean) {
  ctx.clearRect(0, 0, labSceneSize.width, labSceneSize.height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const queued = counts[0] ?? 0;
  const pending = (counts[1] ?? 0) > 0;
  const running = counts[2] ?? 0;
  const phase = (time / 3.2) % 1;
  const queuePhase = motion && queued > 0 ? phase : undefined;
  const workerPhase = motion && counts[1] != null ? phase : undefined;

  drawConnection(ctx, [216, 142], [264, 130], queuePhase);
  drawConnection(ctx, [456, 130], [504, 142], pending ? workerPhase : undefined);

  const queue = projection(120, 147);
  const worker = projection(360, 135);
  const pods = projection(600, 147);
  drawPlatform(ctx, queue);
  drawPlatform(ctx, worker);
  drawPlatform(ctx, pods);
  drawQueue(ctx, queue, queued, queuePhase);
  drawWorker(ctx, worker, pending, workerPhase);
  drawRunning(ctx, pods, running, motion && running > 0 ? phase : undefined);
}
