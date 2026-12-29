import { GraphData, GraphLink, GraphNode } from '../core/graph.model';
import { GraphHierarchyService } from '../services/graph-hierarchy.service';
import { GraphStyleConfig, GraphStyleService, hexToRgb } from '../services/graph-style.service';

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface GraphSelectionSnapshot {
  focusedNode: GraphNode | null;
  focusedCluster: string | null;
  selectionIntensity: number;
  highlightNodes: Set<string>;
  semiHighlightNodes: Set<string>;
  rootClusterNodes: Set<string>;
  highlightLinks: Set<GraphLink>;
  searchMatchingNodes: Set<string>;
}

/** How long a selection change takes to fade nodes/links to their new look. */
export const FADE_MS = 320;

/** Muted slate tint unrelated links fade toward while something is selected. */
const DIM_LINK_RGB = { r: 71, g: 85, b: 105 };

/** Matches 3d-force-graph's default nodeRelSize (radius = cbrt(val) * 4). */
const NODE_REL_SIZE = 4;

export function getEndpointId(target: string | GraphNode): string {
  return typeof target === 'object' ? target.id : target;
}

export function nodeValToRadius(val: number): number {
  return Math.cbrt(Math.max(val, 0.01)) * NODE_REL_SIZE;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function lerpRgba(a: Rgba, b: Rgba, t: number): Rgba {
  return {
    r: lerp(a.r, b.r, t),
    g: lerp(a.g, b.g, t),
    b: lerp(a.b, b.b, t),
    a: lerp(a.a, b.a, t),
  };
}

function rgba(c: { r: number; g: number; b: number }, a: number): Rgba {
  return { r: c.r, g: c.g, b: c.b, a };
}

function parseRgbList(rgb: string, a: number): Rgba {
  const [r, g, b] = rgb.split(',').map((v) => +v);
  return { r, g, b, a };
}

export function calculateNodeColor(
  node: GraphNode,
  sel: GraphSelectionSnapshot,
  style: GraphStyleConfig,
  hierarchy: GraphHierarchyService,
  styleService: GraphStyleService,
): Rgba {
  const base = hierarchy.getNodeBaseColor(node);
  const op = style.opacities;
  const I = sel.selectionIntensity;
  if (I === 0.0) return rgba(base, 1);

  if (sel.searchMatchingNodes.size > 0) {
    if (sel.searchMatchingNodes.has(node.id)) return parseRgbList(styleService.levelColor(1).rgb, 1);
    if (sel.semiHighlightNodes.has(node.id)) return parseRgbList(hierarchy.getLevelColor(node).rgb, op.sameCluster);
    return rgba(base, 1 - (1 - op.unrelated) * I);
  }

  if (sel.highlightNodes.has(node.id)) {
    if (sel.focusedNode && sel.focusedNode.id === node.id) {
      return rgba(hexToRgb(style.scene.focusedNodeColor), 1);
    }
    return rgba(base, 1);
  }

  if (sel.semiHighlightNodes.has(node.id)) {
    return parseRgbList(hierarchy.getLevelColor(node).rgb, 1 - (1 - op.sameCluster) * I);
  }

  if (sel.rootClusterNodes.has(node.id)) {
    return parseRgbList(hierarchy.getLevelColor(node).rgb, 1 - (1 - op.sameRoot) * I);
  }

  return rgba(base, 1 - (1 - op.unrelated) * I);
}

export function calculateNodeRadius(
  node: GraphNode,
  sel: GraphSelectionSnapshot,
  style: GraphStyleConfig,
): number {
  const sizes = style.sizes;
  let val: number;
  if (sel.focusedNode && sel.focusedNode.id === node.id) val = sizes.focused;
  else if (sel.highlightNodes.has(node.id)) val = sizes.highlighted;
  else if (sel.semiHighlightNodes.has(node.id)) val = sizes.semiHighlighted;
  else if (sel.searchMatchingNodes.size > 0 && sel.searchMatchingNodes.has(node.id)) val = sizes.searchMatch;
  else val = node.group === 'module' ? sizes.module : sizes.default;
  return nodeValToRadius(val);
}

/**
 * When a cluster is focused, computes a depth attenuation factor in `(0, 1]` for links inside it:
 * - `1.0` for links touching a direct child node or bridging two different direct child sub-clusters;
 * - `0.5` for links strictly inside a direct child sub-cluster;
 * - `0.25`, `0.125`, ... halving for each deeper nested sub-cluster level.
 * Returns `0` if either endpoint is outside `focusedCluster`.
 */
export function clusterLinkDepthFactor(link: GraphLink, focusedCluster: string): number {
  const s = typeof link.source === 'object' ? (link.source as GraphNode) : null;
  const t = typeof link.target === 'object' ? (link.target as GraphNode) : null;
  if (!s || !t) return 1;

  const sSub = s.subsystem || '';
  const tSub = t.subsystem || '';
  const prefix = focusedCluster + ' / ';
  const sInside = sSub === focusedCluster || sSub.startsWith(prefix);
  const tInside = tSub === focusedCluster || tSub.startsWith(prefix);
  if (!sInside || !tInside) return 0;

  if (sSub === focusedCluster || tSub === focusedCluster) return 1;

  const baseDepth = focusedCluster.split(' / ').length;
  const sLevels = s._levels || sSub.split(' / ');
  const tLevels = t._levels || tSub.split(' / ');

  // Count how many sub-cluster levels below focusedCluster both endpoints share.
  let extraDepth = 0;
  const maxShared = Math.min(sLevels.length, tLevels.length);
  for (let i = baseDepth; i < maxShared; i++) {
    if (sLevels[i] === tLevels[i]) extraDepth++;
    else break;
  }

  return Math.pow(0.5, extraDepth);
}

/**
 * Returns the highlight factor in `[0, 1]` for a link under the current search/cluster selection.
 * `1` = full highlight, `0.5 / 0.25 / ...` = nested sub-cluster attenuation, `0` = not matched.
 */
function searchLinkFactor(link: GraphLink, sel: GraphSelectionSnapshot): number {
  if (sel.searchMatchingNodes.size === 0) return 0;
  const sId = getEndpointId(link.source);
  const tId = getEndpointId(link.target);
  if (!sel.searchMatchingNodes.has(sId) || !sel.searchMatchingNodes.has(tId)) return 0;
  if (sel.focusedCluster) {
    return clusterLinkDepthFactor(link, sel.focusedCluster);
  }
  return 1;
}

export function calculateLinkColor(
  link: GraphLink,
  sel: GraphSelectionSnapshot,
  style: GraphStyleConfig,
  hierarchy: GraphHierarchyService,
  clusterDensityScale = 1,
): Rgba {
  const base = hierarchy.getLinkBaseColor(link);
  const sId = getEndpointId(link.source);
  const tId = getEndpointId(link.target);
  const op = style.linkOpacities;
  const I = sel.selectionIntensity;

  if (I === 0.0) return rgba(base, op.idle);
  if (sel.highlightLinks.has(link)) return rgba(base, lerp(op.idle, op.focused, I));
  const matchFactor = searchLinkFactor(link, sel);
  if (matchFactor > 0) {
    const targetAlpha = Math.max(op.unrelated, op.internalCluster * matchFactor * clusterDensityScale);
    return rgba(base, lerp(op.idle, targetAlpha, I));
  }
  if (sel.semiHighlightNodes.has(sId) && sel.semiHighlightNodes.has(tId)) {
    return rgba(base, lerp(op.idle, op.siblingCluster, I));
  }
  return lerpRgba(rgba(base, op.idle), rgba(DIM_LINK_RGB, op.unrelated), I);
}

export function calculateLinkWidth(
  link: GraphLink,
  sel: GraphSelectionSnapshot,
  style: GraphStyleConfig,
): number {
  const w = style.linkWidths;
  const I = sel.selectionIntensity;
  if (I > 0) {
    if (sel.highlightLinks.has(link)) return lerp(w.base, w.highlighted, I);
    const matchFactor = searchLinkFactor(link, sel);
    if (matchFactor > 0) {
      const targetWidth = lerp(w.base, w.searchMatch, matchFactor);
      return lerp(w.base, targetWidth, I);
    }
  }
  return w.base;
}

export interface LinkParticleSpec {
  count: number;
  width: number;
  speed: number;
  color: { r: number; g: number; b: number };
}

export function calculateLinkParticles(
  link: GraphLink,
  sel: GraphSelectionSnapshot,
  style: GraphStyleConfig,
  hierarchy: GraphHierarchyService,
): LinkParticleSpec {
  const p = style.particles;
  const isHighlighted = sel.highlightLinks.has(link);
  let count = 0;
  if (sel.selectionIntensity === 0.0) {
    count = p.idleCount;
  } else if (isHighlighted) {
    count = p.highlightedCount;
  } else {
    const matchFactor = searchLinkFactor(link, sel);
    if (matchFactor > 0) {
      // Halve particle count per nested level (floor so deep sub-clusters stay quiet).
      count = Math.floor(p.searchCount * matchFactor);
    }
  }

  const baseSpeed = isHighlighted ? p.highlightedSpeed : p.speed;
  const rel = (link.relation || '').toLowerCase();
  const speed = rel === 'imports' ? -baseSpeed : baseSpeed;
  const width = isHighlighted ? p.highlightedWidth : p.width;

  return {
    count,
    width,
    speed,
    color: hierarchy.getLinkBaseColor(link),
  };
}

interface Fade<T> {
  from: T;
  to: T;
  cur: T;
}

/**
 * Tracks smooth transitions (fades) for node colors, link colors and link widths
 * across selection and style updates. Driven by the main render loop (no extra rAF).
 */
export class GraphVisualAnimator {
  private nodeColors = new Map<string, Fade<Rgba>>();
  private nodeRadii = new Map<string, number>();
  private linkColors = new Map<GraphLink, Fade<Rgba>>();
  private linkWidths = new Map<GraphLink, Fade<number>>();
  private fadeStart = 0;
  private animating = false;

  clear(): void {
    this.nodeColors.clear();
    this.nodeRadii.clear();
    this.linkColors.clear();
    this.linkWidths.clear();
    this.animating = false;
  }

  retarget(
    data: GraphData,
    sel: GraphSelectionSnapshot,
    style: GraphStyleConfig,
    hierarchy: GraphHierarchyService,
    styleService: GraphStyleService,
    nowMs: number,
  ): void {
    const copyRgba = (c: Rgba): Rgba => ({ r: c.r, g: c.g, b: c.b, a: c.a });

    for (const node of data.nodes) {
      const targetColor = calculateNodeColor(node, sel, style, hierarchy, styleService);
      const existing = this.nodeColors.get(node.id);
      if (existing) {
        existing.from = copyRgba(existing.cur);
        existing.to = targetColor;
      } else {
        this.nodeColors.set(node.id, { from: targetColor, to: targetColor, cur: copyRgba(targetColor) });
      }
      this.nodeRadii.set(node.id, calculateNodeRadius(node, sel, style));
    }

    // When a very large cluster is focused (hundreds of direct links), attenuate link opacity
    // smoothly so the web stays readable while small clusters keep full brightness.
    let clusterDensityScale = 1;
    if (sel.focusedCluster && sel.searchMatchingNodes.size > 0) {
      let directCount = 0;
      for (const link of data.links) {
        if (searchLinkFactor(link, sel) >= 1) directCount++;
      }
      if (directCount > 80) {
        clusterDensityScale = Math.max(0.42, Math.sqrt(80 / directCount));
      }
    }

    for (const link of data.links) {
      const targetColor = calculateLinkColor(link, sel, style, hierarchy, clusterDensityScale);
      const existingColor = this.linkColors.get(link);
      if (existingColor) {
        existingColor.from = copyRgba(existingColor.cur);
        existingColor.to = targetColor;
      } else {
        this.linkColors.set(link, { from: targetColor, to: targetColor, cur: copyRgba(targetColor) });
      }

      const targetWidth = calculateLinkWidth(link, sel, style);
      const existingWidth = this.linkWidths.get(link);
      if (existingWidth) {
        existingWidth.from = existingWidth.cur;
        existingWidth.to = targetWidth;
      } else {
        this.linkWidths.set(link, { from: targetWidth, to: targetWidth, cur: targetWidth });
      }
    }

    this.fadeStart = nowMs;
    this.animating = true;
  }

  /** Advances active fades. Returns true if any visual values changed this tick. */
  step(nowMs: number): boolean {
    if (!this.animating) return false;
    const t = Math.min(1, Math.max(0, (nowMs - this.fadeStart) / FADE_MS));
    const e = easeInOutCubic(t);

    this.nodeColors.forEach((f) => {
      f.cur = lerpRgba(f.from, f.to, e);
    });
    this.linkColors.forEach((f) => {
      f.cur = lerpRgba(f.from, f.to, e);
    });
    this.linkWidths.forEach((f) => {
      f.cur = lerp(f.from, f.to, e);
    });

    if (t >= 1) {
      this.animating = false;
    }
    return true;
  }

  get isAnimating(): boolean {
    return this.animating;
  }

  getNodeColor(nodeId: string): Rgba {
    return this.nodeColors.get(nodeId)?.cur ?? { r: 100, g: 116, b: 139, a: 1 };
  }

  getNodeRadius(nodeId: string): number {
    return this.nodeRadii.get(nodeId) ?? nodeValToRadius(3.8);
  }

  getLinkColor(link: GraphLink): Rgba {
    return this.linkColors.get(link)?.cur ?? { r: 0, g: 240, b: 255, a: 0.2 };
  }

  getLinkWidth(link: GraphLink): number {
    return this.linkWidths.get(link)?.cur ?? 1.2;
  }
}
