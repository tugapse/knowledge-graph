export interface ScreenBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DeclutterBadgeItem {
  id: string;
  shortName: string;
  count: number;
  x: number;
  y: number;
  scale: number;
  fontSizePx: number;
}

export interface DeclutterPillItem {
  id: string;
  name: string;
  x: number;
  y: number;
  isTarget: boolean;
  scale: number;
}

const MAX_BADGE_SHIFT_PX = 96;
const BADGE_RELAX_ITERS = 12;
const MAX_PILL_SHIFT_PX = 48;
const PILL_RELAX_ITERS = 10;
const PAD_X = 10;
const PAD_Y = 6;
const PILL_PAD_X = 6;
const PILL_PAD_Y = 4;

function estimateBadgeBox(b: DeclutterBadgeItem): ScreenBox {
  const labelLen = b.shortName.length + String(b.count).length + 4;
  const w = (labelLen * b.fontSizePx * 0.62 + 24) * b.scale;
  const h = (b.fontSizePx + 14) * b.scale;
  return { x: b.x, y: b.y, w, h };
}

function estimatePillBox(p: DeclutterPillItem, fontSizePx: number): ScreenBox {
  const w = (p.name.length * fontSizePx * 0.6 + 18) * p.scale;
  const h = (fontSizePx + 10) * p.scale;
  return { x: p.x, y: p.y, w, h };
}

/**
 * Gently nudges overlapping cluster badges apart in 2D screen space so every cluster
 * label remains readable and clickable, while clamping displacement to stay near its cluster.
 */
export function declutterBadges<T extends DeclutterBadgeItem>(badges: T[]): ScreenBox[] {
  const n = badges.length;
  const origins = badges.map((b) => ({ x: b.x, y: b.y }));
  const boxes = badges.map(estimateBadgeBox);

  for (let iter = 0; iter < BADGE_RELAX_ITERS; iter++) {
    let anyOverlap = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const minX = (a.w + b.w) * 0.5 + PAD_X;
        const minY = (a.h + b.h) * 0.5 + PAD_Y;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const ox = minX - Math.abs(dx);
        const oy = minY - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;

        anyOverlap = true;
        // Prefer pushing along the axis of least overlap (mostly vertical for wide badges).
        if (oy <= ox) {
          const dir = dy >= 0 ? 1 : -1;
          const push = oy * 0.52;
          a.y -= dir * push;
          b.y += dir * push;
        } else {
          const dir = dx >= 0 ? 1 : -1;
          const push = ox * 0.52;
          a.x -= dir * push;
          b.x += dir * push;
        }
      }
    }
    if (!anyOverlap) break;
  }

  for (let i = 0; i < n; i++) {
    const dx = boxes[i].x - origins[i].x;
    const dy = boxes[i].y - origins[i].y;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_BADGE_SHIFT_PX) {
      const k = MAX_BADGE_SHIFT_PX / dist;
      boxes[i].x = origins[i].x + dx * k;
      boxes[i].y = origins[i].y + dy * k;
    }
    badges[i].x = Math.round(boxes[i].x * 2) / 2;
    badges[i].y = Math.round(boxes[i].y * 2) / 2;
  }

  return boxes;
}

/**
 * Gently nudges overlapping node pills apart in 2D screen space (and away from active
 * cluster badges) without ever dropping labels, so orbiting the camera never causes
 * pills to pop in and out.
 */
export function declutterPills<T extends DeclutterPillItem>(
  pills: T[],
  badgeBoxes: readonly ScreenBox[],
  pillFontSizePx: number,
): T[] {
  const n = pills.length;
  if (n === 0) return pills;

  const origins = pills.map((p) => ({ x: p.x, y: p.y }));
  const boxes = pills.map((p) => estimatePillBox(p, pillFontSizePx));

  for (let iter = 0; iter < PILL_RELAX_ITERS; iter++) {
    let anyOverlap = false;

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const minX = (a.w + b.w) * 0.5 + PILL_PAD_X;
        const minY = (a.h + b.h) * 0.5 + PILL_PAD_Y;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const ox = minX - Math.abs(dx);
        const oy = minY - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;

        anyOverlap = true;
        const aFixed = pills[i].isTarget;
        const bFixed = pills[j].isTarget;
        if (oy <= ox) {
          const dir = dy >= 0 ? 1 : -1;
          if (aFixed && !bFixed) {
            b.y += dir * oy * 0.8;
          } else if (!aFixed && bFixed) {
            a.y -= dir * oy * 0.8;
          } else if (!aFixed && !bFixed) {
            const push = oy * 0.52;
            a.y -= dir * push;
            b.y += dir * push;
          }
        } else {
          const dir = dx >= 0 ? 1 : -1;
          if (aFixed && !bFixed) {
            b.x += dir * ox * 0.8;
          } else if (!aFixed && bFixed) {
            a.x -= dir * ox * 0.8;
          } else if (!aFixed && !bFixed) {
            const push = ox * 0.52;
            a.x -= dir * push;
            b.x += dir * push;
          }
        }
      }
    }

    for (let i = 0; i < n; i++) {
      if (pills[i].isTarget) continue;
      const a = boxes[i];
      for (const badge of badgeBoxes) {
        const minX = (a.w + badge.w) * 0.5 + PILL_PAD_X;
        const minY = (a.h + badge.h) * 0.5 + PILL_PAD_Y;
        const dx = a.x - badge.x;
        const dy = a.y - badge.y;
        const ox = minX - Math.abs(dx);
        const oy = minY - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;

        anyOverlap = true;
        if (oy <= ox) {
          const dir = dy >= 0 ? 1 : -1;
          a.y += dir * oy * 0.55;
        } else {
          const dir = dx >= 0 ? 1 : -1;
          a.x += dir * ox * 0.55;
        }
      }
    }

    if (!anyOverlap) break;
  }

  for (let i = 0; i < n; i++) {
    if (!pills[i].isTarget) {
      const dx = boxes[i].x - origins[i].x;
      const dy = boxes[i].y - origins[i].y;
      const dist = Math.hypot(dx, dy);
      if (dist > MAX_PILL_SHIFT_PX) {
        const k = MAX_PILL_SHIFT_PX / dist;
        boxes[i].x = origins[i].x + dx * k;
        boxes[i].y = origins[i].y + dy * k;
      }
    }
    pills[i].x = Math.round(boxes[i].x * 2) / 2;
    pills[i].y = Math.round(boxes[i].y * 2) / 2;
  }

  return pills;
}
