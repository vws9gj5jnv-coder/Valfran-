/**
 * INDUSTRIAL ZERO — abandoned processing plant.
 *
 * 64 x 44 m, point-symmetric (180° rotation) so every spawn, pad and power
 * position has an exact counterpart: fair for free-for-all.
 *
 *   NW  Loading Bay   — container lanes, crate clusters, barrels (flank routes)
 *   N   Gantry        — long cover wall + extraction pad, hazard grate lane
 *   NE  Machine Hall  — enclosed room with auto-doors, RAIL pod inside (risk ↔ reward),
 *                       north service corridor sealed by a shutter (opens on BREACH)
 *   C   Reactor       — central column, destructible ring, energy core drop
 *   (south half is the mirror image)
 *
 * Every element exists for a reason; see docs/LEVEL_DESIGN.md.
 */
import type { CrateDef, DoorDef, HazardDef, MapDef, PillarDef, WallDef, WallStyle } from './types';
import type { Vec2 } from '../../core/math';
import type { WeaponId } from '../weapons';

const HALF_W = 32;
const HALF_H = 22;

function box(cx: number, cy: number, w: number, h: number) {
  return { minX: cx - w / 2, minY: cy - h / 2, maxX: cx + w / 2, maxY: cy + h / 2 };
}

function wall(cx: number, cy: number, w: number, h: number, style: WallStyle, height: number, variant = 0): WallDef {
  return { ...box(cx, cy, w, h), style, height, variant };
}

function mirrorBox<T extends { minX: number; minY: number; maxX: number; maxY: number }>(b: T): T {
  return { ...b, minX: -b.maxX, maxX: -b.minX, minY: -b.maxY, maxY: -b.minY };
}

function mirrorPt<T extends Vec2>(p: T): T {
  return { ...p, x: -p.x, y: -p.y };
}

function sym<T extends { minX: number; minY: number; maxX: number; maxY: number }>(list: T[]): T[] {
  return [...list, ...list.map(mirrorBox)];
}

function symPts<T extends Vec2>(list: T[]): T[] {
  return [...list, ...list.map(mirrorPt)];
}

// ---------------------------------------------------------------- walls
const T = 1; // perimeter thickness
const perimeter: WallDef[] = [
  wall(0, HALF_H + T / 2, HALF_W * 2 + T * 2, T, 'perimeter', 3.2),
  wall(0, -HALF_H - T / 2, HALF_W * 2 + T * 2, T, 'perimeter', 3.2),
  wall(HALF_W + T / 2, 0, T, HALF_H * 2, 'perimeter', 3.2),
  wall(-HALF_W - T / 2, 0, T, HALF_H * 2, 'perimeter', 3.2),
];

// North half (mirrored to the south).
const northWalls: WallDef[] = [
  // --- Loading Bay (NW): containers
  wall(-19, 13, 6.2, 2.5, 'container', 2.6, 0),
  wall(-11, 17.6, 6.2, 2.5, 'container', 2.6, 1),
  wall(-26.6, 8.6, 2.5, 6.2, 'container', 2.6, 2),
  wall(-14.2, 7.4, 2.5, 5.2, 'container', 2.6, 1),
  wall(-23.4, 19.4, 2.5, 4.2, 'container', 2.6, 0),
  // --- Gantry (N)
  wall(0, 11.4, 9, 0.9, 'gantry', 1.4),
  wall(-5.2, 15.6, 0.9, 3.6, 'cover', 1.1),
  wall(5.2, 15.6, 0.9, 3.6, 'cover', 1.1),
  // --- Machine Hall (NE): room x 12..24, y 9..19 ; doors on south and east walls
  wall(14.4, 9, 4.8, 0.8, 'hallWall', 2.4),
  wall(21.6, 9, 4.8, 0.8, 'hallWall', 2.4),
  wall(12, 11, 0.8, 4.8, 'hallWall', 2.4),
  wall(12, 17.6, 0.8, 3.6, 'hallWall', 2.4),
  wall(24, 10.8, 0.8, 4.4, 'hallWall', 2.4),
  wall(24, 17.2, 0.8, 4.4, 'hallWall', 2.4),
  wall(14.9, 19.4, 5.8, 0.8, 'hallWall', 2.4),
  wall(21.1, 19.4, 5.8, 0.8, 'hallWall', 2.4),
  // machinery inside the hall
  wall(15.6, 13.2, 2.2, 2.2, 'machine', 1.7, 0),
  wall(20.6, 15.8, 2.2, 2.2, 'machine', 1.7, 1),
  // --- East lane outside the hall
  wall(28.4, 7.2, 2.6, 2.6, 'machine', 1.7, 2),
  // --- Mid-west lane
  wall(-21, 1.8, 3, 3, 'machine', 1.7, 1),
  // --- Center low covers
  wall(-4.8, 2.7, 1.9, 0.9, 'cover', 1.0),
  wall(4.8, 2.7, 1.9, 0.9, 'cover', 1.0),
];

const pillars: PillarDef[] = [
  { x: 0, y: 0, r: 1.8, height: 4.5, style: 'reactor' },
  ...symPts<PillarDef>([
    { x: -11, y: 2.2, r: 0.75, height: 3.4, style: 'pillar' },
    { x: 9.4, y: 18.4, r: 1.1, height: 2.4, style: 'tank' },
    { x: -29, y: -0.5, r: 1.2, height: 2.6, style: 'tank' },
  ]),
];

const northCrates: CrateDef[] = [
  { ...box(-20.6, 17.4, 1.2, 1.2), hp: 50 },
  { ...box(-19.3, 17.4, 1.2, 1.2), hp: 50 },
  { ...box(-8.2, 11.4, 1.2, 1.2), hp: 50 },
  { ...box(-8.2, 12.7, 1.2, 1.2), hp: 50 },
  { ...box(2.9, 4.8, 1.2, 1.2), hp: 50 },
  { ...box(-2.9, 4.8, 1.2, 1.2), hp: 50 },
  { ...box(9.2, 6.2, 1.2, 1.2), hp: 50 },
  { ...box(17.2, 4.8, 1.2, 1.2), hp: 50 },
  { ...box(18.5, 4.8, 1.2, 1.2), hp: 50 },
  { ...box(27.4, 12.4, 1.2, 1.2), hp: 50 },
  { ...box(-25.4, 2.4, 1.2, 1.2), hp: 50 },
];

const northBarrels: Vec2[] = [
  { x: -15.9, y: 12.2 },
  { x: -4.6, y: 9.8 },
  { x: 18, y: 11.6 },
  { x: 29.6, y: 19.6 },
  { x: -23.2, y: 4.6 },
];

const northDoors: DoorDef[] = [
  { ...box(18, 9, 2.4, 0.6), mode: 'auto' },
  { ...box(24, 14, 0.6, 2.4), mode: 'auto' },
  { ...box(18, 19.4, 2.4, 0.6), mode: 'shutter' },
];

const hazards: HazardDef[] = sym<HazardDef>([{ ...box(0, 7.4, 7, 1.5), dps: 28 }]);

const spawns: Vec2[] = symPts([
  { x: -29.5, y: 20 },
  { x: -16.5, y: 20.4 },
  { x: -2.5, y: 19.6 },
  { x: 14, y: 21 },
  { x: 29.5, y: 10.2 },
  { x: -29.4, y: 13.4 },
  { x: -9.5, y: 7.6 },
  { x: 21.2, y: 2.6 },
]);

const extractionPads: Vec2[] = symPts([
  { x: -26.8, y: 15.2 },
  { x: 0, y: 17.8 },
  { x: 28.6, y: 16.2 },
]);

const cellSpots: Vec2[] = symPts([
  { x: -22.2, y: 15.8 },
  { x: -9.4, y: 14.6 },
  { x: -28.4, y: 4.2 },
  { x: 18.2, y: 13.8 },
  { x: 28.8, y: 2.4 },
  { x: 7.6, y: 9.4 },
  { x: -16.8, y: 3.4 },
]);

const weaponPods: { x: number; y: number; weapon: WeaponId }[] = symPts([
  { x: -17.2, y: 9.8, weapon: 'shock' as WeaponId },
  { x: 18, y: 17.2, weapon: 'rail' as WeaponId },
  { x: 7.2, y: 15.4, weapon: 'vortex' as WeaponId },
]);

const lamps: Vec2[] = symPts([
  { x: -19, y: 9.6 },
  { x: 0, y: 14.8 },
  { x: 18, y: 14 },
  { x: -27, y: 19.5 },
  { x: 27.5, y: 4.5 },
  { x: -10.5, y: 4.8 },
]);

export const INDUSTRIAL_ZERO: MapDef = {
  id: 'industrial_zero',
  nameKey: 'map.industrial_zero',
  halfW: HALF_W,
  halfH: HALF_H,
  walls: [...perimeter, ...sym(northWalls)],
  pillars,
  crates: sym(northCrates),
  barrels: symPts(northBarrels),
  doors: sym(northDoors),
  hazards,
  spawns,
  extractionPads,
  cellSpots,
  weaponPods,
  coreDrops: symPts([{ x: 0, y: 4.2 }]),
  lamps,
};
