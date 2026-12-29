import { describe, expect, it } from 'vitest';
import { declutterBadges, filterOverlappingPills } from './label-declutter';

describe('label-declutter', () => {
  it('separates overlapping badges while bounding maximum shift', () => {
    const badges = [
      { id: 'a', shortName: 'ENVIRONMENT', count: 2, x: 400, y: 300, scale: 1, fontSizePx: 14 },
      { id: 'b', shortName: 'I18N', count: 2, x: 405, y: 302, scale: 1, fontSizePx: 14 },
    ];
    declutterBadges(badges);

    expect(Math.abs(badges[0].y - badges[1].y)).toBeGreaterThan(20);
    expect(Math.hypot(badges[0].x - 400, badges[0].y - 300)).toBeLessThanOrEqual(65);
  });

  it('always keeps target pill and drops lower-priority colliding pills', () => {
    const badgeBoxes = [{ x: 200, y: 200, w: 120, h: 28 }];
    const pills = [
      { id: 'target', name: 'editor.ts', x: 200, y: 200, isTarget: true, scale: 1.2 },
      { id: 'collide', name: 'other.ts', x: 205, y: 202, isTarget: false, scale: 1 },
      { id: 'clear', name: 'far.ts', x: 600, y: 400, isTarget: false, scale: 1 },
    ];

    const kept = filterOverlappingPills(pills, badgeBoxes, 13);
    expect(kept.map((p) => p.id)).toEqual(['target', 'clear']);
  });
});
