/**
 * Grid navigation for bots: 0.5 m cells, clearance-inflated, A* with octile
 * heuristic (no corner cutting) + line-of-sight string pulling.
 * Dynamic blockers (crates, barrels, shutters) are refreshed incrementally.
 */
import type { World } from '../sim/world';
import type { Vec2 } from '../core/math';
import { circleAABBOverlap } from '../core/math';

const CELL = 0.5;
const CLEARANCE = 0.5;
const SQRT2 = Math.SQRT2;

export class NavGrid {
  readonly w: number;
  readonly h: number;
  readonly ox: number;
  readonly oy: number;
  /** 0 = free, 1 = static block, 2 = dynamic block. */
  readonly blocked: Uint8Array;
  readonly staticBlocked: Uint8Array;
  /** Extra traversal cost (hazards). */
  readonly cost: Float32Array;
  private readonly world: World;
  // A* scratch buffers (reused).
  private readonly g: Float32Array;
  private readonly f: Float32Array;
  private readonly parent: Int32Array;
  private readonly visit: Uint32Array;
  private readonly closed: Uint32Array;
  private stamp = 0;
  private readonly heap: number[] = [];

  constructor(world: World) {
    this.world = world;
    const m = world.map;
    this.ox = -m.halfW;
    this.oy = -m.halfH;
    this.w = Math.round((m.halfW * 2) / CELL);
    this.h = Math.round((m.halfH * 2) / CELL);
    const n = this.w * this.h;
    this.blocked = new Uint8Array(n);
    this.staticBlocked = new Uint8Array(n);
    this.cost = new Float32Array(n);
    this.g = new Float32Array(n);
    this.f = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.visit = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = y * this.w + x;
        const cx = this.ox + (x + 0.5) * CELL;
        const cy = this.oy + (y + 0.5) * CELL;
        let b = 0;
        for (const wl of m.walls) if (circleAABBOverlap(cx, cy, CLEARANCE, wl)) b = 1;
        if (!b) for (const p of m.pillars) if (Math.hypot(cx - p.x, cy - p.y) < p.r + CLEARANCE) b = 1;
        this.staticBlocked[i] = b;
        let c = 0;
        for (const hz of m.hazards) if (circleAABBOverlap(cx, cy, 0.3, hz)) c = 3;
        this.cost[i] = c;
      }
    }
    this.refreshAll();
  }

  refreshAll(): void {
    this.blocked.set(this.staticBlocked);
    this.refreshDynamic(-Infinity, -Infinity, Infinity, Infinity);
  }

  /** Recomputes dynamic blockers in a world-space rectangle. */
  refreshDynamic(minX: number, minY: number, maxX: number, maxY: number): void {
    const w = this.world;
    const x0 = Math.max(0, this.cellX(minX - 1));
    const x1 = Math.min(this.w - 1, this.cellX(maxX + 1));
    const y0 = Math.max(0, this.cellY(minY - 1));
    const y1 = Math.min(this.h - 1, this.cellY(maxY + 1));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * this.w + x;
        if (this.staticBlocked[i]) continue;
        const cx = this.ox + (x + 0.5) * CELL;
        const cy = this.oy + (y + 0.5) * CELL;
        let b = 0;
        for (const c of w.crates) if (c.alive && circleAABBOverlap(cx, cy, CLEARANCE, c)) b = 2;
        if (!b) for (const br of w.barrels) if (br.alive && Math.hypot(cx - br.x, cy - br.y) < br.r + CLEARANCE) b = 2;
        if (!b) for (const d of w.doors) if (d.mode === 'shutter' && d.open < 0.6 && w.time >= d.forcedOpenUntil && circleAABBOverlap(cx, cy, CLEARANCE, d)) b = 2;
        this.blocked[i] = b;
      }
    }
  }

  cellX(x: number): number {
    return Math.floor((x - this.ox) / CELL);
  }

  cellY(y: number): number {
    return Math.floor((y - this.oy) / CELL);
  }

  center(i: number, out: Vec2): Vec2 {
    out.x = this.ox + ((i % this.w) + 0.5) * CELL;
    out.y = this.oy + (Math.floor(i / this.w) + 0.5) * CELL;
    return out;
  }

  isFree(x: number, y: number): boolean {
    const cx = this.cellX(x);
    const cy = this.cellY(y);
    if (cx < 0 || cy < 0 || cx >= this.w || cy >= this.h) return false;
    return this.blocked[cy * this.w + cx] === 0;
  }

  /** Nearest free cell index to a world point (spiral search). */
  nearestFree(x: number, y: number): number {
    const cx = Math.max(0, Math.min(this.w - 1, this.cellX(x)));
    const cy = Math.max(0, Math.min(this.h - 1, this.cellY(y)));
    if (this.blocked[cy * this.w + cx] === 0) return cy * this.w + cx;
    for (let r = 1; r < 12; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
          if (this.blocked[ny * this.w + nx] === 0) return ny * this.w + nx;
        }
      }
    }
    return -1;
  }

  /**
   * A* from world point to world point. Returns smoothed waypoints (excluding
   * the start) or null when unreachable. `hazardActive` makes hazard cells
   * nearly impassable while they are live.
   */
  findPath(sx: number, sy: number, tx: number, ty: number, hazardActive: boolean, maxExpand = 6000): Vec2[] | null {
    const start = this.nearestFree(sx, sy);
    const goal = this.nearestFree(tx, ty);
    if (start < 0 || goal < 0) return null;
    if (start === goal) return [{ x: tx, y: ty }];
    this.stamp++;
    const W = this.w;
    const gx = goal % W;
    const gy = Math.floor(goal / W);
    const heap = this.heap;
    heap.length = 0;
    this.visit[start] = this.stamp;
    this.g[start] = 0;
    this.f[start] = this.heur(start % W, Math.floor(start / W), gx, gy);
    this.parent[start] = -1;
    this.push(start);
    let expanded = 0;
    let found = false;
    while (heap.length > 0) {
      const cur = this.pop();
      if (cur === goal) {
        found = true;
        break;
      }
      if (this.closed[cur] === this.stamp) continue;
      this.closed[cur] = this.stamp;
      if (++expanded > maxExpand) break;
      const cx = cur % W;
      const cy = Math.floor(cur / W);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= this.h) continue;
          const ni = ny * W + nx;
          if (this.blocked[ni]) continue;
          if (dx && dy && (this.blocked[cy * W + nx] || this.blocked[ny * W + cx])) continue; // no corner cutting
          if (this.closed[ni] === this.stamp) continue;
          const extra = this.cost[ni]! * (hazardActive ? 10 : 1);
          const ng = this.g[cur]! + (dx && dy ? SQRT2 : 1) * (1 + extra);
          if (this.visit[ni] !== this.stamp || ng < this.g[ni]!) {
            this.visit[ni] = this.stamp;
            this.g[ni] = ng;
            this.f[ni] = ng + this.heur(nx, ny, gx, gy);
            this.parent[ni] = cur;
            this.push(ni);
          }
        }
      }
    }
    if (!found) return null;
    const cells: number[] = [];
    for (let c = goal; c !== -1; c = this.parent[c]!) cells.push(c);
    cells.reverse();
    return this.smooth(sx, sy, cells, tx, ty);
  }

  private smooth(sx: number, sy: number, cells: number[], tx: number, ty: number): Vec2[] {
    const pts: Vec2[] = cells.map((c) => this.center(c, { x: 0, y: 0 }));
    pts[pts.length - 1] = { x: tx, y: ty };
    const out: Vec2[] = [];
    let ax = sx;
    let ay = sy;
    let i = 0;
    const phys = this.world.physics;
    while (i < pts.length) {
      // Advance as far as we can see with a body-sized sweep.
      let j = pts.length - 1;
      while (j > i) {
        const p = pts[j]!;
        if (phys.lineOfSight(ax, ay, p.x, p.y, 0.42)) break;
        j--;
      }
      const p = pts[j]!;
      out.push(p);
      ax = p.x;
      ay = p.y;
      i = j + 1;
    }
    return out;
  }

  private heur(x0: number, y0: number, x1: number, y1: number): number {
    const dx = Math.abs(x0 - x1);
    const dy = Math.abs(y0 - y1);
    return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
  }

  private push(i: number): void {
    const heap = this.heap;
    const f = this.f;
    heap.push(i);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (f[heap[p]!]! <= f[i]!) break;
      heap[k] = heap[p]!;
      k = p;
    }
    heap[k] = i;
  }

  private pop(): number {
    const heap = this.heap;
    const f = this.f;
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      let k = 0;
      const n = heap.length;
      for (;;) {
        const l = 2 * k + 1;
        if (l >= n) break;
        const r = l + 1;
        const c = r < n && f[heap[r]!]! < f[heap[l]!]! ? r : l;
        if (f[heap[c]!]! >= f[last]!) break;
        heap[k] = heap[c]!;
        k = c;
      }
      heap[k] = last;
    }
    return top;
  }

  /** Flood fill from a point; returns the number of reachable free cells (map validation). */
  reachableFrom(x: number, y: number): Set<number> {
    const start = this.nearestFree(x, y);
    const seen = new Set<number>();
    if (start < 0) return seen;
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const c = stack.pop()!;
      const cx = c % this.w;
      const cy = Math.floor(c / this.w);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
        const ni = ny * this.w + nx;
        if (this.blocked[ni] || seen.has(ni)) continue;
        seen.add(ni);
        stack.push(ni);
      }
    }
    return seen;
  }
}
