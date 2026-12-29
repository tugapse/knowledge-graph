import { describe, expect, it } from 'vitest';
import { declutterBadges, declutterPills } from './label-declutter';

describe('label-declutter', () => {
  it('separates overlapping badges while bounding maximum shift', () => {
    const badges = [
      { id: 'a', shortName: 'ENVIRONMENT', count: 2, x: 400, y: 300, scale: 1, fontSizePx: 14 },
      { id: 'b', shortName: 'I18N', count: 2, x: 405, y: 302, scale: 1, fontSizePx: 14 },
    ];
    declutterBadges(badges);

    expect(Math.abs(badges[0].y - badges[1].y)).toBeGreaterThan(20);
    expect(Math.hypot(badges[0].x - 400, badges[0].y - 300)).toBeLessThanOrEqual(97);
  });

  it('preserves all pills and nudges overlapping non-target pills away from target and badges', () => {
    const badgeBoxes = [{ x: 200, y: 200, w: 120, h: 28 }];
    const pills = [
      { id: 'target', name: 'editor.ts', x: 200, y: 200, isTarget: true, scale: 1.2 },
      { id: 'collide', name: 'other.ts', x: 205, y: 202, isTarget: false, scale: 1 },
      { id: 'clear', name: 'far.ts', x: 600, y: 400, isTarget: false, scale: 1 },
    ];

    const result = declutterPills(pills, badgeBoxes, 13);
    expect(result.map((p) => p.id)).toEqual(['target', 'collide', 'clear']);
    // Target stays anchored at its original coordinates.
    expect(result[0].x).toBe(200);
    expect(result[0].y).toBe(200);
    // Colliding pill is nudged away instead of dropped, within max shift.
    expect(Math.abs(result[1].y - 202)).toBeGreaterThan(15);
    expect(Math.hypot(result[1].x - 205, result[1].y - 202)).toBeLessThanOrEqual(49);
    // Unrelated pill does not move.
    expect(result[2].x).toBe(600);
    expect(result[2].y).toBe(400);
  });
});
