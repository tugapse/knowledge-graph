import { ClusterGroup, GraphConfig } from '../core/graph.model';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface PlacedChild {
  key: string;
  fullPath: string;
  footprint: number;
  x: number;
  y: number;
  z: number;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const RELAX_ITERATIONS = 10;

/**
 * Computes hierarchical 3D cluster target centers bottom-up so that larger clusters
 * (more nodes and/or larger sub-clusters) automatically get proportionally more room
 * between siblings and parents, preventing overlapping "blobs" in large codebases.
 */
export function layoutClusterHierarchy(
  clusterGroups: Record<string, ClusterGroup>,
  hierarchyObj: Record<string, any>,
  orbits: GraphConfig['physics']['orbits'],
): void {
  const footprints = new Map<string, number>();
  computeFootprints(hierarchyObj, clusterGroups, orbits, 1, '', footprints);
  placeChildren(hierarchyObj, clusterGroups, footprints, orbits, { x: 0, y: 0, z: 0 }, 1, '', 0);
}

function computeFootprints(
  hierarchyObj: Record<string, any>,
  clusterGroups: Record<string, ClusterGroup>,
  orbits: GraphConfig['physics']['orbits'],
  level: number,
  currentPath: string,
  out: Map<string, number>,
): number {
  const keys = Object.keys(hierarchyObj).filter(Boolean);
  if (keys.length === 0) return 0;

  const baseR = orbits.base[level] ?? 15;
  const scaleR = orbits.scale[level] ?? 4;
  const gap = Math.max(24, baseR * 0.35);

  let areaSum = 0;
  let maxChild = 0;

  for (const key of keys) {
    const fullPath = currentPath ? `${currentPath} / ${key}` : key;
    const nodeCount = clusterGroups[fullPath]?.length ?? 1;
    const subObj = hierarchyObj[key];
    const hasSub = typeof subObj === 'object' && Object.keys(subObj).length > 0;

    const leafR = Math.max(40, baseR * 0.42 + Math.sqrt(nodeCount) * scaleR * 0.65);
    let r = leafR;
    if (hasSub) {
      const subR = computeFootprints(subObj, clusterGroups, orbits, level + 1, fullPath, out);
      r = Math.max(leafR, subR);
    }

    out.set(fullPath, r);
    const padded = r + gap;
    areaSum += padded * padded;
    if (r > maxChild) maxChild = r;
  }

  if (keys.length === 1) {
    return maxChild;
  }
  const shellR = Math.sqrt(areaSum) * 0.62;
  return shellR + maxChild;
}

function placeChildren(
  hierarchyObj: Record<string, any>,
  clusterGroups: Record<string, ClusterGroup>,
  footprints: Map<string, number>,
  orbits: GraphConfig['physics']['orbits'],
  parentCenter: Vec3,
  level: number,
  currentPath: string,
  parentAngle: number,
): void {
  const keys = Object.keys(hierarchyObj).filter(Boolean);
  if (keys.length === 0) return;

  const baseR = orbits.base[level] ?? 15;
  const scaleR = orbits.scale[level] ?? 4;
  const gap = Math.max(24, baseR * 0.35);

  // Interleave largest and smallest children for balanced visual distribution around the shell.
  const sorted = keys
    .map((key) => {
      const fullPath = currentPath ? `${currentPath} / ${key}` : key;
      return { key, fullPath, footprint: footprints.get(fullPath) ?? 45 };
    })
    .sort((a, b) => b.footprint - a.footprint);

  const ordered: typeof sorted = [];
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo <= hi) {
    ordered.push(sorted[lo++]);
    if (lo <= hi) ordered.push(sorted[hi--]);
  }

  let areaSum = 0;
  for (const item of ordered) {
    const padded = item.footprint + gap;
    areaSum += padded * padded;
  }
  const shellR = ordered.length <= 1 ? 0 : Math.sqrt(areaSum) * 0.62;

  const placed: PlacedChild[] = ordered.map((item, i) => {
    const count = ordered.length;
    if (count === 1) {
      return { ...item, x: parentCenter.x, y: parentCenter.y, z: parentCenter.z };
    }

    const nodeCount = clusterGroups[item.fullPath]?.length ?? 1;
    const orbitR = baseR + Math.sqrt(nodeCount) * scaleR;
    const dist = Math.max(orbitR, shellR);

    let dx: number;
    let dy: number;
    let dz: number;

    if (count === 2) {
      const sign = i === 0 ? 1 : -1;
      dx = sign * Math.cos(parentAngle);
      dy = sign * 0.2;
      dz = sign * Math.sin(parentAngle);
    } else if (count === 3) {
      const a = parentAngle + (2 * Math.PI * i) / 3;
      dx = Math.cos(a);
      dy = (i % 2 === 0 ? 1 : -1) * 0.25;
      dz = Math.sin(a);
    } else {
      // Fibonacci sphere slightly flattened on Y for widescreen framing.
      const t = 1 - ((2 * i + 1) / count);
      const yFlat = t * 0.72;
      const radial = Math.sqrt(Math.max(0.01, 1 - t * t));
      const theta = parentAngle + i * GOLDEN_ANGLE;
      dx = Math.cos(theta) * radial;
      dy = yFlat;
      dz = Math.sin(theta) * radial;
    }

    const len = Math.hypot(dx, dy, dz) || 1;
    return {
      ...item,
      x: parentCenter.x + (dx / len) * dist,
      y: parentCenter.y + (dy / len) * dist,
      z: parentCenter.z + (dz / len) * dist,
    };
  });

  // Pairwise sphere separation so no two sibling clusters overlap regardless of size ratio.
  // Also enforce a shell-proportional floor so small siblings spread evenly instead of clumping
  // together when one sibling (e.g. a 770-node cluster) is much larger than the rest.
  const evenSpreadGap = placed.length > 2 ? (shellR / Math.sqrt(placed.length)) * 1.4 : 0;
  for (let iter = 0; iter < RELAX_ITERATIONS; iter++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++) {
      const a = placed[i];
      for (let j = i + 1; j < placed.length; j++) {
        const b = placed[j];
        const minDist = Math.max(a.footprint + b.footprint + gap, evenSpreadGap);
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dz = b.z - a.z;
        let d = Math.hypot(dx, dy, dz);
        if (d >= minDist) continue;
        if (d < 1e-4) {
          dx = 1;
          dy = 0.2;
          dz = 0.1;
          d = Math.hypot(dx, dy, dz);
        }
        const overlap = (minDist - d) * 0.52;
        const ux = dx / d;
        const uy = dy / d;
        const uz = dz / d;
        a.x -= ux * overlap;
        a.y -= uy * overlap;
        a.z -= uz * overlap;
        b.x += ux * overlap;
        b.y += uy * overlap;
        b.z += uz * overlap;
        moved = true;
      }
    }
    if (!moved) break;
  }

  // Re-center siblings around parentCenter so each parent sits cleanly at its children's centroid.
  if (placed.length > 1) {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const p of placed) {
      sx += p.x;
      sy += p.y;
      sz += p.z;
    }
    const ox = sx / placed.length - parentCenter.x;
    const oy = sy / placed.length - parentCenter.y;
    const oz = sz / placed.length - parentCenter.z;
    for (const p of placed) {
      p.x -= ox;
      p.y -= oy;
      p.z -= oz;
    }
  }

  for (const p of placed) {
    const center: Vec3 = { x: p.x, y: p.y, z: p.z };
    if (clusterGroups[p.fullPath]) {
      clusterGroups[p.fullPath].targetCenter = center;
    }
    const subObj = hierarchyObj[p.key];
    if (typeof subObj === 'object' && Object.keys(subObj).length > 0) {
      const angle = Math.atan2(p.z - parentCenter.z, p.x - parentCenter.x);
      placeChildren(subObj, clusterGroups, footprints, orbits, center, level + 1, p.fullPath, angle);
    }
  }
}
