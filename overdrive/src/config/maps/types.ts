import type { AABB, Vec2 } from '../../core/math';
import type { WeaponId } from '../weapons';

export type WallStyle = 'perimeter' | 'container' | 'hallWall' | 'machine' | 'cover' | 'gantry';

export interface WallDef extends AABB {
  style: WallStyle;
  /** Visual height in meters (gameplay is 2D: every wall blocks movement and shots). */
  height: number;
  /** Variant index for colour / prop selection in the renderer. */
  variant: number;
}

export interface PillarDef {
  x: number;
  y: number;
  r: number;
  height: number;
  style: 'reactor' | 'pillar' | 'tank';
}

export interface CrateDef extends AABB {
  hp: number;
}

export interface DoorDef extends AABB {
  /** 'auto' opens when someone is near; 'shutter' only opens during the breach event. */
  mode: 'auto' | 'shutter';
}

export interface HazardDef extends AABB {
  dps: number;
}

export interface MapDef {
  id: string;
  nameKey: string;
  halfW: number;
  halfH: number;
  walls: WallDef[];
  pillars: PillarDef[];
  crates: CrateDef[];
  barrels: Vec2[];
  doors: DoorDef[];
  hazards: HazardDef[];
  spawns: Vec2[];
  extractionPads: Vec2[];
  cellSpots: Vec2[];
  weaponPods: { x: number; y: number; weapon: WeaponId }[];
  /** Candidate positions for the rare energy core event (one picked per event). */
  coreDrops: Vec2[];
  /** Render-only decoration anchors (lamps, signage, cables). */
  lamps: Vec2[];
}
