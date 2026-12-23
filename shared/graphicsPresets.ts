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
  rockDensity: number;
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
    fogNear: 45,
    fogFar: 130,
    farClip: 180,
    foliageDensity: 0.45,
    rockDensity: 0.5,
    waterReflections: false,
  },
  medium: {
    quality: 'medium',
    label: 'Medium',
    maxPixelRatio: 1.5,
    antialias: true,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    fogNear: 65,
    fogFar: 175,
    farClip: 240,
    foliageDensity: 0.75,
    rockDensity: 0.8,
    waterReflections: true,
  },
  high: {
    quality: 'high',
    label: 'High',
    maxPixelRatio: 2.0,
    antialias: true,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    fogNear: 85,
    fogFar: 220,
    farClip: 300,
    foliageDensity: 1.0,
    rockDensity: 1.0,
    waterReflections: true,
  },
};
