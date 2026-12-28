import { describe, expect, it } from 'vitest';
import { ENGINE_QUALITY_PRESETS, PRESET_SPHERE_RESOLUTION, presetConfig } from './graph-quality';

describe('graph-quality', () => {
  it('returns an independent copy for each preset', () => {
    const a = presetConfig('high');
    a.renderScale = 0.5;
    expect(ENGINE_QUALITY_PRESETS.high.renderScale).toBe(1.0);
  });

  it('orders sphere resolution monotonically from low to ultra', () => {
    expect(PRESET_SPHERE_RESOLUTION.low).toBeLessThan(PRESET_SPHERE_RESOLUTION.medium);
    expect(PRESET_SPHERE_RESOLUTION.medium).toBeLessThan(PRESET_SPHERE_RESOLUTION.high);
    expect(PRESET_SPHERE_RESOLUTION.high).toBeLessThan(PRESET_SPHERE_RESOLUTION.ultra);
  });
});
