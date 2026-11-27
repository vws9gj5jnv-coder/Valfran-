import { circleAABBPush, segmentAABB, segmentCircle, type AABB, type Vec2 } from '../core/math';
import type { PillarDef, WallDef } from '../config/maps/types';
import type { Barrel, Crate, Door } from './types';

export type HitKind = 'none' | 'wall' | 'pillar' | 'crate' | 'barrel' | 'door';

export interface RayHit {
  t: number;
  kind: HitKind;
  index: number;
  nx: number;
  ny: number;
}

const CELL = 2;

/**
 * Collision world. Static geometry (walls, pillars) is bucketed into a
 * uniform grid; dynamic blockers (crates, barrels, doors) are few and tested
 * directly. All queries are allocation-free (results go into caller-owned
 * objects) because they run thousands of times per second.
 */
export class Physics {
  readonly walls: WallDef[];
  readonly pillars: PillarDef[];
  crates: Crate[] = [];
  barrels: Barrel[] = [];
  doors: Door[] = [];
  private readonly gw: number;
  private readonly gh: number;
  private readonly ox: number;
  private readonly oy: number;
  /** Per cell: list of static indices (walls >= 0, pillars encoded as -(i+1)). */
  private readonly grid: number[][];
  private stamp = 1;
  private readonly wallStamp: Uint32Array;
  private readonly pillarStamp: Uint32Array;
  private readonly tmp: Vec2 = { x: 0, y: 0 };
  private readonly tmpN: Vec2 = { x: 0, y: 0 };

  constructor(halfW: number, halfH: number, walls: WallDef[], pillars: PillarDef[]) {
    this.walls = walls;
    this.pillars = pillars;
    this.ox = -halfW - 2;
    this.oy = -halfH - 2;
    this.gw = Math.ceil((halfW * 2 + 4) / CELL);
    this.gh = Math.ceil((halfH * 2 + 4) / CELL);
    this.grid = Array.from({ length: this.gw * this.gh }, () => [] as number[]);
    this.wallStamp = new Uint32Array(walls.length);
    this.pillarStamp = new Uint32Array(pillars.length);
    walls.forEach((w, i) => this.insert(w.minX, w.minY, w.maxX, w.maxY, i));
    pillars.forEach((p, i) => this.insert(p.x - p.r, p.y - p.r, p.x + p.r, p.y + p.r, -(i + 1)));
  }

  private insert(minX: number, minY: number, maxX: number, maxY: number, code: number): void {
    const x0 = this.cx(minX);
    const x1 = this.cx(maxX);
    const y0 = this.cy(minY);
    const y1 = this.cy(maxY);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.grid[y * this.gw + x]!.push(code);
  }

  private cx(x: number): number {
    return Math.max(0, Math.min(this.gw - 1, Math.floor((x - this.ox) / CELL)));
  }

  private cy(y: number): number {
    return Math.max(0, Math.min(this.gh - 1, Math.floor((y - this.oy) / CELL)));
  }

  static doorBlocks(d: Door): boolean {
    return d.open < 0.6;
  }

  /**
   * Push a circle out of all blockers. Returns the accumulated correction in
   * `out` (also applied to the returned position via caller). `ignoreDynamic`
   * lets ghosts / spectators skip crates.
   */
  resolveCircle(pos: Vec2, r: number, normalOut?: Vec2): boolean {
    let any = false;
    let nx = 0;
    let ny = 0;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      this.stamp++;
      const x0 = this.cx(pos.x - r);
      const x1 = this.cx(pos.x + r);
      const y0 = this.cy(pos.y - r);
      const y1 = this.cy(pos.y + r);
      for (let gy = y0; gy <= y1; gy++) {
        for (let gx = x0; gx <= x1; gx++) {
          const cell = this.grid[gy * this.gw + gx]!;
          for (let k = 0; k < cell.length; k++) {
            const code = cell[k]!;
            if (code >= 0) {
              if (this.wallStamp[code] === this.stamp) continue;
              this.wallStamp[code] = this.stamp;
              if (circleAABBPush(pos.x, pos.y, r, this.walls[code]!, this.tmp)) {
                pos.x += this.tmp.x;
                pos.y += this.tmp.y;
                nx += this.tmp.x;
                ny += this.tmp.y;
                moved = true;
              }
            } else {
              const i = -code - 1;
              if (this.pillarStamp[i] === this.stamp) continue;
              this.pillarStamp[i] = this.stamp;
              const p = this.pillars[i]!;
              if (this.pushFromCircle(pos, r, p.x, p.y, p.r)) {
                nx += this.tmp.x;
                ny += this.tmp.y;
                moved = true;
              }
            }
          }
        }
      }
      for (const c of this.crates) {
        if (!c.alive) continue;
        if (circleAABBPush(pos.x, pos.y, r, c, this.tmp)) {
          pos.x += this.tmp.x;
          pos.y += this.tmp.y;
          nx += this.tmp.x;
          ny += this.tmp.y;
          moved = true;
        }
      }
      for (const d of this.doors) {
        if (!Physics.doorBlocks(d)) continue;
        if (circleAABBPush(pos.x, pos.y, r, d, this.tmp)) {
          pos.x += this.tmp.x;
          pos.y += this.tmp.y;
          nx += this.tmp.x;
          ny += this.tmp.y;
          moved = true;
        }
      }
      for (const b of this.barrels) {
        if (!b.alive) continue;
        if (this.pushFromCircle(pos, r, b.x, b.y, b.r)) {
          nx += this.tmp.x;
          ny += this.tmp.y;
          moved = true;
        }
      }
      if (!moved) break;
      any = true;
    }
    if (normalOut) {
      const l = Math.hypot(nx, ny);
      normalOut.x = l > 1e-6 ? nx / l : 0;
      normalOut.y = l > 1e-6 ? ny / l : 0;
    }
    return any;
  }

  private pushFromCircle(pos: Vec2, r: number, cx: number, cy: number, cr: number): boolean {
    const dx = pos.x - cx;
    const dy = pos.y - cy;
    const rr = r + cr;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) return false;
    const d = Math.sqrt(d2);
    const nx = d > 1e-6 ? dx / d : 1;
    const ny = d > 1e-6 ? dy / d : 0;
    const pen = rr - d;
    pos.x += nx * pen;
    pos.y += ny * pen;
    this.tmp.x = nx * pen;
    this.tmp.y = ny * pen;
    return true;
  }

  /** True if the circle overlaps any blocker (used for spawn / pickup validation). */
  overlaps(x: number, y: number, r: number): boolean {
    const p = { x, y };
    return this.resolveCircle(p, r);
  }

  /**
   * Swept ray against all blockers, radius-expanded. Writes the nearest hit
   * into `out` (kind 'none' and t = 1 when clear).
   */
  raycast(x0: number, y0: number, dx: number, dy: number, radius: number, out: RayHit, ignoreDynamic = false): RayHit {
    out.t = 1;
    out.kind = 'none';
    out.index = -1;
    out.nx = 0;
    out.ny = 0;
    const x1 = x0 + dx;
    const y1 = y0 + dy;
    this.stamp++;
    // Walk grid cells covered by the segment's bounding box. Segments are
    // short per tick; long rails still only touch a thin band of cells.
    const minX = Math.min(x0, x1) - radius;
    const maxX = Math.max(x0, x1) + radius;
    const minY = Math.min(y0, y1) - radius;
    const maxY = Math.max(y0, y1) + radius;
    const gx0 = this.cx(minX);
    const gx1 = this.cx(maxX);
    const gy0 = this.cy(minY);
    const gy1 = this.cy(maxY);
    const segLen = Math.hypot(dx, dy) || 1;
    const lineNx = -dy / segLen;
    const lineNy = dx / segLen;
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        // Skip cells far from the infinite line (cheap band test).
        const ccx = this.ox + (gx + 0.5) * CELL;
        const ccy = this.oy + (gy + 0.5) * CELL;
        if (Math.abs((ccx - x0) * lineNx + (ccy - y0) * lineNy) > CELL * 0.75 + radius) continue;
        const cell = this.grid[gy * this.gw + gx]!;
        for (let k = 0; k < cell.length; k++) {
          const code = cell[k]!;
          if (code >= 0) {
            if (this.wallStamp[code] === this.stamp) continue;
            this.wallStamp[code] = this.stamp;
            const w = this.walls[code]!;
            this.testBox(x0, y0, dx, dy, radius, w, 'wall', code, out);
          } else {
            const i = -code - 1;
            if (this.pillarStamp[i] === this.stamp) continue;
            this.pillarStamp[i] = this.stamp;
            const p = this.pillars[i]!;
            this.testCircle(x0, y0, dx, dy, p.x, p.y, p.r + radius, 'pillar', i, out);
          }
        }
      }
    }
    if (!ignoreDynamic) {
      for (const c of this.crates) if (c.alive) this.testBox(x0, y0, dx, dy, radius, c, 'crate', c.id, out);
      for (const d of this.doors) if (Physics.doorBlocks(d)) this.testBox(x0, y0, dx, dy, radius, d, 'door', d.id, out);
      for (const b of this.barrels) if (b.alive) this.testCircle(x0, y0, dx, dy, b.x, b.y, b.r + radius, 'barrel', b.id, out);
    }
    return out;
  }

  private testBox(x0: number, y0: number, dx: number, dy: number, r: number, b: AABB, kind: HitKind, index: number, out: RayHit): void {
    const e = { minX: b.minX - r, minY: b.minY - r, maxX: b.maxX + r, maxY: b.maxY + r };
    const t = segmentAABB(x0, y0, dx, dy, e, this.tmpN);
    if (t >= 0 && t < out.t) {
      out.t = t;
      out.kind = kind;
      out.index = index;
      out.nx = this.tmpN.x;
      out.ny = this.tmpN.y;
      if (out.nx === 0 && out.ny === 0) {
        // Started inside: report a normal opposing the ray.
        const l = Math.hypot(dx, dy) || 1;
        out.nx = -dx / l;
        out.ny = -dy / l;
      }
    }
  }

  private testCircle(x0: number, y0: number, dx: number, dy: number, cx: number, cy: number, r: number, kind: HitKind, index: number, out: RayHit): void {
    const t = segmentCircle(x0, y0, dx, dy, cx, cy, r);
    if (t >= 0 && t < out.t) {
      out.t = t;
      out.kind = kind;
      out.index = index;
      const hx = x0 + dx * t - cx;
      const hy = y0 + dy * t - cy;
      const l = Math.hypot(hx, hy) || 1;
      out.nx = hx / l;
      out.ny = hy / l;
    }
  }

  private readonly losHit: RayHit = { t: 1, kind: 'none', index: -1, nx: 0, ny: 0 };

  lineOfSight(x0: number, y0: number, x1: number, y1: number, radius = 0): boolean {
    this.raycast(x0, y0, x1 - x0, y1 - y0, radius, this.losHit);
    return this.losHit.kind === 'none';
  }
}
