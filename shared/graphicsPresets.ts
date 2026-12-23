import type { GraphicsQuality } from './types.ts';

export interface GraphicsConfig {
  quality: GraphicsQuality;
  label: string;
  maxPixelRatio: number;
  antialias: boolean;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  textureSize: 256 | 512;
  cloudLayers: 1 | 2;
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

/**
 * Three tiered rendering presets tailored to hardware capability:
 * - low: weaker Android smartphones (fast fill-rate, 256px PBR maps, shadows off)
 * - high: capable Android devices (balanced shadows, 512px PBR maps, layered clouds)
 * - ultra: PC & flagship GPUs (crisp 2048px soft shadows, full density, extended draw distance)
 */
export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsConfig> = {
  low: {
    quality: 'low',
    label: 'Low',
    maxPixelRatio: 1.0,
    antialias: false,
    shadowsEnabled: false,
    shadowMapSize: 512,
    textureSize: 256,
    cloudLayers: 1,
    fogNear: 75,
    fogFar: 230,
    farClip: 340,
    foliageDensity: 0.44,
    grassDensity: 0.28,
    rockDensity: 0.48,
    lodDistance: 78,
    cullDistance: 185,
    waterReflections: false,
  },
  high: {
    quality: 'high',
    label: 'High',
    maxPixelRatio: 1.5,
    antialias: true,
    shadowsEnabled: true,
    shadowMapSize: 1536,
    textureSize: 512,
    cloudLayers: 2,
    fogNear: 120,
    fogFar: 350,
    farClip: 500,
    foliageDensity: 0.78,
    grassDensity: 0.7,
    rockDensity: 0.82,
    lodDistance: 132,
    cullDistance: 310,
    waterReflections: true,
  },
  ultra: {
    quality: 'ultra',
    label: 'Ultra',
    maxPixelRatio: 2.0,
    antialias: true,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    textureSize: 512,
    cloudLayers: 2,
    fogNear: 165,
    fogFar: 490,
    farClip: 680,
    foliageDensity: 1.0,
    grassDensity: 1.0,
    rockDensity: 1.0,
    lodDistance: 195,
    cullDistance: 460,
    waterReflections: true,
  },
};
