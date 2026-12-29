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
const PAD_X = 10;
const PAD_Y = 6;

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

function boxesOverlap(a: ScreenBox, b: ScreenBox): boolean {
  return (
    Math.abs(a.x - b.x) < (a.w + b.w) * 0.5 + PAD_X &&
    Math.abs(a.y - b.y) < (a.h + b.h) * 0.5 + PAD_Y
  );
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
 * Filters node pills in priority order, keeping the target node always and dropping
 * lower-priority pills that would collide with visible cluster badges or higher-priority pills.
 */
export function filterOverlappingPills<T extends DeclutterPillItem>(
  pills: T[],
  badgeBoxes: readonly ScreenBox[],
  pillFontSizePx: number,
): T[] {
  const kept: T[] = [];
  const occupied: ScreenBox[] = [...badgeBoxes];

  for (const pill of pills) {
    const box = estimatePillBox(pill, pillFontSizePx);
    if (pill.isTarget) {
      kept.push(pill);
      occupied.push(box);
      continue;
    }
    let collides = false;
    for (const occ of occupied) {
      if (boxesOverlap(box, occ)) {
        collides = true;
        break;
      }
    }
    if (!collides) {
      kept.push(pill);
      occupied.push(box);
    }
  }

  return kept;
}
