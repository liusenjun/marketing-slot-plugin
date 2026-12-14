// This module has no host dependencies so its output can be checked directly
// against @mastergo/plugin-typings without replacing the legacy mg surface.
interface Stop {
  position: number;
  color: { r: number; g: number; b: number; a: number };
}
type Point = { x: number; y: number };
type Size = { width: number; height: number };

function fromPoints(stops: readonly Stop[], points: readonly [Point, Point], size: Size) {
  const [a, b] = points;
  const dx = b.x - a.x, dy = b.y - a.y;
  const squaredLength = (dx * size.width) ** 2 + (dy * size.height) ** 2;
  if (!(squaredLength > 1e-12)) throw new Error("渐变轴长度非法");
  // Project in pixel coordinates; normalized-space rotation alone changes
  // diagonal gradient direction when a rectangle changes aspect ratio.
  const ux = size.width ** 2 * dx / squaredLength;
  const uy = size.height ** 2 * dy / squaredLength;
  const vx = -size.width * size.height * dy / squaredLength;
  const vy = size.width * size.height * dx / squaredLength;
  const transform: [[number, number, number], [number, number, number]] = [
    [ux, uy, -ux * a.x - uy * a.y],
    [vx, vy, .5 - vx * a.x - vy * a.y],
  ];
  const gradientHandlePositions: [Point, Point] = [{ ...a }, { ...b }];
  return { type: "GRADIENT_LINEAR" as const, transform, gradientHandlePositions,
    gradientStops: stops.map(stop => ({ position: stop.position, color: { ...stop.color } })) };
}

export function linearGradientPaint(stops: readonly Stop[], angle = 180) {
  const radians = angle * Math.PI / 180;
  const dx = Math.sin(radians) / 2;
  const dy = -Math.cos(radians) / 2;
  // MasterGo accepts TWO handles. A third Figma-style point is rejected.
  return fromPoints(stops, [
    { x: .5 - dx, y: .5 - dy },
    { x: .5 + dx, y: .5 + dy },
  ], { width: 1, height: 1 });
}

export function resizeLinearGradientPaint(stops: readonly Stop[], points: readonly [Point, Point],
  source: Size, target: Size) {
  const cx = (points[0].x + points[1].x) / 2;
  const cy = (points[0].y + points[1].y) / 2;
  const dx = (points[1].x - points[0].x) * source.width / source.height * target.height / target.width;
  const dy = points[1].y - points[0].y;
  return fromPoints(stops, [
    { x: cx - dx / 2, y: cy - dy / 2 },
    { x: cx + dx / 2, y: cy + dy / 2 },
  ], target);
}
