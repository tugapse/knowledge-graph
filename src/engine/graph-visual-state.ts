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

export function calculateLinkColor(
  link: GraphLink,
  sel: GraphSelectionSnapshot,
  style: GraphStyleConfig,
  hierarchy: GraphHierarchyService,
): Rgba {
  const base = hierarchy.getLinkBaseColor(link);
  const sId = getEndpointId(link.source);
  const tId = getEndpointId(link.target);
  const op = style.linkOpacities;
  const I = sel.selectionIntensity;

  if (I === 0.0) return rgba(base, op.idle);
  if (sel.highlightLinks.has(link)) return rgba(base, lerp(op.idle, op.focused, I));
  if (sel.searchMatchingNodes.size > 0 && sel.searchMatchingNodes.has(sId) && sel.searchMatchingNodes.has(tId)) {
    return rgba(base, lerp(op.idle, op.internalCluster, I));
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
    const sId = getEndpointId(link.source);
    const tId = getEndpointId(link.target);
    if (sel.searchMatchingNodes.size > 0 && sel.searchMatchingNodes.has(sId) && sel.searchMatchingNodes.has(tId)) {
      return lerp(w.base, w.searchMatch, I);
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
  } else if (sel.searchMatchingNodes.size > 0) {
    const sId = getEndpointId(link.source);
    const tId = getEndpointId(link.target);
    if (sel.searchMatchingNodes.has(sId) && sel.searchMatchingNodes.has(tId)) {
      count = p.searchCount;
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

    for (const link of data.links) {
      const targetColor = calculateLinkColor(link, sel, style, hierarchy);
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
