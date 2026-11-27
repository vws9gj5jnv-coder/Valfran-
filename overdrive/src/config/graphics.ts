export type QualityId = 'economy' | 'standard' | 'high' | 'ultra';

export interface QualityProfile {
  id: QualityId;
  /** Upper bound for devicePixelRatio. */
  pixelRatioCap: number;
  /** Starting render scale (dynamic resolution may lower it). */
  renderScale: number;
  minRenderScale: number;
  shadows: boolean;
  shadowMapSize: number;
  post: boolean;
  bloom: boolean;
  particles: number;
  pointLights: boolean;
  antialias: boolean;
  /** Default frame cap for the profile (user can override). */
  fps: 30 | 60 | 120;
}

export const QUALITY: Record<QualityId, QualityProfile> = {
  economy: { id: 'economy', pixelRatioCap: 1, renderScale: 0.8, minRenderScale: 0.6, shadows: false, shadowMapSize: 0, post: false, bloom: false, particles: 400, pointLights: false, antialias: false, fps: 30 },
  standard: { id: 'standard', pixelRatioCap: 1.5, renderScale: 1, minRenderScale: 0.7, shadows: false, shadowMapSize: 0, post: true, bloom: false, particles: 900, pointLights: true, antialias: false, fps: 60 },
  high: { id: 'high', pixelRatioCap: 2, renderScale: 1, minRenderScale: 0.75, shadows: true, shadowMapSize: 1024, post: true, bloom: true, particles: 1600, pointLights: true, antialias: false, fps: 60 },
  ultra: { id: 'ultra', pixelRatioCap: 3, renderScale: 1, minRenderScale: 0.8, shadows: true, shadowMapSize: 2048, post: true, bloom: true, particles: 2400, pointLights: true, antialias: true, fps: 120 },
};

export function defaultQuality(): QualityId {
  if (typeof window === 'undefined') return 'standard';
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  if (coarse) return mem <= 3 ? 'economy' : 'standard';
  return 'high';
}
