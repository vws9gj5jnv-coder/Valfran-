/**
 * 2D math helpers for the simulation plane.
 * The simulation runs on the X/Y plane (Y maps to world -Z in the renderer).
 * Functions are allocation-free where it matters (out parameters) so the
 * hot loop does not generate garbage during combat.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export interface AABB {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const EPS = 1e-6;
export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;

export function v2(x = 0, y = 0): Vec2 {
  return { x, y };
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function invLerp(a: number, b: number, v: number): number {
  return Math.abs(b - a) < EPS ? 0 : (v - a) / (b - a);
}

/** Frame-rate independent exponential smoothing. `rate` is 1/seconds. */
export function damp(current: number, target: number, rate: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}

export function len(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

export function dist(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

export function dist2(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function normalizeAngle(a: number): number {
  a = a % TAU;
  if (a > Math.PI) a -= TAU;
  else if (a < -Math.PI) a += TAU;
  return a;
}

/** Signed smallest difference b - a in radians. */
export function angleDiff(a: number, b: number): number {
  return normalizeAngle(b - a);
}

export function dampAngle(current: number, target: number, rate: number, dt: number): number {
  return current + angleDiff(current, target) * (1 - Math.exp(-rate * dt));
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** Clamp a vector's length in place. */
export function clampLen(v: Vec2, max: number): Vec2 {
  const l2 = v.x * v.x + v.y * v.y;
  if (l2 > max * max) {
    const s = max / Math.sqrt(l2);
    v.x *= s;
    v.y *= s;
  }
  return v;
}

export function pointInAABB(x: number, y: number, b: AABB): boolean {
  return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
}

export function aabbOverlap(a: AABB, b: AABB): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

export function circleAABBOverlap(cx: number, cy: number, r: number, b: AABB): boolean {
  const nx = clamp(cx, b.minX, b.maxX);
  const ny = clamp(cy, b.minY, b.maxY);
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

/**
 * Push a circle out of an AABB. Writes the correction into `out` and returns
 * true if there was penetration. Handles the "center inside box" case.
 */
export function circleAABBPush(cx: number, cy: number, r: number, b: AABB, out: Vec2): boolean {
  const nx = clamp(cx, b.minX, b.maxX);
  const ny = clamp(cy, b.minY, b.maxY);
  let dx = cx - nx;
  let dy = cy - ny;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return false;
  if (d2 > EPS) {
    const d = Math.sqrt(d2);
    const pen = r - d;
    out.x = (dx / d) * pen;
    out.y = (dy / d) * pen;
    return true;
  }
  // Center inside the box: push along the axis of least penetration.
  const left = cx - b.minX;
  const right = b.maxX - cx;
  const down = cy - b.minY;
  const up = b.maxY - cy;
  const m = Math.min(left, right, down, up);
  out.x = 0;
  out.y = 0;
  if (m === left) out.x = -(left + r);
  else if (m === right) out.x = right + r;
  else if (m === down) out.y = -(down + r);
  else out.y = up + r;
  dx = out.x;
  dy = out.y;
  return true;
}

/**
 * Ray (segment) vs AABB using the slab method.
 * Returns entry t in [0, 1] or -1 when no hit. `normalOut` receives the face normal.
 */
export function segmentAABB(
  x0: number,
  y0: number,
  dx: number,
  dy: number,
  b: AABB,
  normalOut?: Vec2,
): number {
  let tmin = 0;
  let tmax = 1;
  let nx = 0;
  let ny = 0;
  if (Math.abs(dx) < EPS) {
    if (x0 < b.minX || x0 > b.maxX) return -1;
  } else {
    const inv = 1 / dx;
    let t1 = (b.minX - x0) * inv;
    let t2 = (b.maxX - x0) * inv;
    let n = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      n = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = n;
      ny = 0;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (Math.abs(dy) < EPS) {
    if (y0 < b.minY || y0 > b.maxY) return -1;
  } else {
    const inv = 1 / dy;
    let t1 = (b.minY - y0) * inv;
    let t2 = (b.maxY - y0) * inv;
    let n = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      n = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = 0;
      ny = n;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (normalOut) {
    normalOut.x = nx;
    normalOut.y = ny;
  }
  return tmin;
}

/**
 * Segment vs circle. Returns the smallest t in [0,1] where the segment enters
 * the circle, 0 if it starts inside, or -1 when there is no intersection.
 */
export function segmentCircle(
  x0: number,
  y0: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  r: number,
): number {
  const fx = x0 - cx;
  const fy = y0 - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  if (a < EPS) return -1;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : -1;
}

/** Closest distance from point to segment, squared. */
export function pointSegmentDist2(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l2 = dx * dx + dy * dy;
  let t = l2 > EPS ? ((px - x0) * dx + (py - y0) * dy) / l2 : 0;
  t = clamp01(t);
  const qx = x0 + dx * t - px;
  const qy = y0 + dy * t - py;
  return qx * qx + qy * qy;
}

export function expandAABB(b: AABB, r: number): AABB {
  return { minX: b.minX - r, minY: b.minY - r, maxX: b.maxX + r, maxY: b.maxY + r };
}

export function aabbFromCenter(cx: number, cy: number, w: number, h: number): AABB {
  return { minX: cx - w / 2, minY: cy - h / 2, maxX: cx + w / 2, maxY: cy + h / 2 };
}
