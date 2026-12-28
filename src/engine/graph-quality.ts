export type EngineQualityPreset = 'low' | 'medium' | 'high' | 'ultra';
export type EngineAntiAliasingMode = 'none' | 'fxaa' | 'msaa';
export type EngineToneMappingMode = 'none' | 'reinhard' | 'aces';

export interface EngineQualityConfig {
  preset: EngineQualityPreset;
  antiAliasing: EngineAntiAliasingMode;
  toneMapping: EngineToneMappingMode;
  bloomEnabled: boolean;
  bloomIntensity: number;
  bloomThreshold: number;
  fogEnabled: boolean;
  fogDensity: number;
  starfieldEnabled: boolean;
  renderScale: number;
  dynamicResolution: boolean;
}

export const ENGINE_QUALITY_PRESETS: Record<EngineQualityPreset, EngineQualityConfig> = {
  low: {
    preset: 'low',
    antiAliasing: 'none',
    toneMapping: 'aces',
    bloomEnabled: false,
    bloomIntensity: 0.25,
    bloomThreshold: 0.82,
    fogEnabled: true,
    fogDensity: 0.00045,
    starfieldEnabled: false,
    renderScale: 0.75,
    dynamicResolution: true,
  },
  medium: {
    preset: 'medium',
    antiAliasing: 'fxaa',
    toneMapping: 'aces',
    bloomEnabled: true,
    bloomIntensity: 0.3,
    bloomThreshold: 0.8,
    fogEnabled: true,
    fogDensity: 0.00045,
    starfieldEnabled: true,
    renderScale: 0.9,
    dynamicResolution: false,
  },
  high: {
    preset: 'high',
    antiAliasing: 'fxaa',
    toneMapping: 'aces',
    bloomEnabled: true,
    bloomIntensity: 0.38,
    bloomThreshold: 0.76,
    fogEnabled: true,
    fogDensity: 0.00045,
    starfieldEnabled: true,
    renderScale: 1.0,
    dynamicResolution: false,
  },
  ultra: {
    preset: 'ultra',
    antiAliasing: 'msaa',
    toneMapping: 'aces',
    bloomEnabled: true,
    bloomIntensity: 0.44,
    bloomThreshold: 0.72,
    fogEnabled: true,
    fogDensity: 0.00042,
    starfieldEnabled: true,
    renderScale: 1.25,
    dynamicResolution: false,
  },
};

export const PRESET_SPHERE_RESOLUTION: Record<EngineQualityPreset, number> = {
  low: 10,
  medium: 14,
  high: 20,
  ultra: 28,
};

export function presetConfig(preset: EngineQualityPreset): EngineQualityConfig {
  return { ...ENGINE_QUALITY_PRESETS[preset] };
}
