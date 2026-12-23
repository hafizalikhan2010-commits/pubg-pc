import type { GraphicsQuality } from './types.ts';

export interface GraphicsConfig {
  quality: GraphicsQuality;
  label: string;
  maxPixelRatio: number;
  antialias: boolean;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  fogNear: number;
  fogFar: number;
  farClip: number;
  foliageDensity: number;
  grassDensity: number;
  rockDensity: number;
  lodDistance: number;
  cullDistance: number;
  waterReflections: boolean;
}

export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsConfig> = {
  low: {
    quality: 'low',
    label: 'Low',
    maxPixelRatio: 1.0,
    antialias: false,
    shadowsEnabled: false,
    shadowMapSize: 512,
    fogNear: 75,
    fogFar: 220,
    farClip: 320,
    foliageDensity: 0.42,
    grassDensity: 0.25,
    rockDensity: 0.45,
    lodDistance: 75,
    cullDistance: 175,
    waterReflections: false,
  },
  medium: {
    quality: 'medium',
    label: 'Medium',
    maxPixelRatio: 1.5,
    antialias: true,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    fogNear: 110,
    fogFar: 320,
    farClip: 460,
    foliageDensity: 0.72,
    grassDensity: 0.6,
    rockDensity: 0.78,
    lodDistance: 115,
    cullDistance: 270,
    waterReflections: true,
  },
  high: {
    quality: 'high',
    label: 'High',
    maxPixelRatio: 2.0,
    antialias: true,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    fogNear: 150,
    fogFar: 440,
    farClip: 620,
    foliageDensity: 1.0,
    grassDensity: 1.0,
    rockDensity: 1.0,
    lodDistance: 165,
    cullDistance: 420,
    waterReflections: true,
  },
};
