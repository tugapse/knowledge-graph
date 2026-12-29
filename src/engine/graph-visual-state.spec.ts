import { describe, expect, it } from 'vitest';
import { GraphLink, GraphNode } from '../core/graph.model';
import { GraphHierarchyService } from '../services/graph-hierarchy.service';
import { GraphStyleService } from '../services/graph-style.service';
import {
  FADE_MS,
  GraphSelectionSnapshot,
  GraphVisualAnimator,
  calculateLinkColor,
  calculateLinkParticles,
  calculateLinkWidth,
  calculateNodeRadius,
  clusterNodeOpacity,
  nodeValToRadius,
} from './graph-visual-state';

const emptySelection = (): GraphSelectionSnapshot => ({
  focusedNode: null,
  focusedCluster: null,
  focusedClusterShowsLinks: false,
  selectionIntensity: 0,
  highlightNodes: new Set(),
  semiHighlightNodes: new Set(),
  rootClusterNodes: new Set(),
  highlightLinks: new Set(),
  searchMatchingNodes: new Set(),
});

describe('graph-visual-state', () => {
  it('computes node radius from volume value', () => {
    expect(nodeValToRadius(1)).toBeCloseTo(4, 5);
    expect(nodeValToRadius(8)).toBeCloseTo(8, 5);
  });

  it('uses focused and highlighted sizes when selected', () => {
    const styleService = new GraphStyleService();
    const style = styleService.defaults;
    const node: GraphNode = { id: 'a', group: 'class' };

    expect(calculateNodeRadius(node, emptySelection(), style)).toBeCloseTo(nodeValToRadius(style.sizes.default), 5);

    const focusedSel = { ...emptySelection(), focusedNode: node, selectionIntensity: 1 };
    expect(calculateNodeRadius(node, focusedSel, style)).toBeCloseTo(nodeValToRadius(style.sizes.focused), 5);
  });

  it('reverses particle speed for imports links', () => {
    const styleService = new GraphStyleService();
    const hierarchy = new GraphHierarchyService(styleService);
    const link: GraphLink = { source: 'a', target: 'b', relation: 'imports' };

    const spec = calculateLinkParticles(link, emptySelection(), styleService.defaults, hierarchy);
    expect(spec.count).toBe(styleService.defaults.particles.idleCount);
    expect(spec.speed).toBeLessThan(0);
  });

  it('smoothly interpolates node and link colors over FADE_MS', () => {
    const styleService = new GraphStyleService();
    const hierarchy = new GraphHierarchyService(styleService);
    const animator = new GraphVisualAnimator();

    const a: GraphNode = { id: 'a', group: 'module', _levels: ['CORE'] };
    const b: GraphNode = { id: 'b', group: 'class', _levels: ['OTHER'] };
    const link: GraphLink = { source: a, target: b, relation: 'calls' };
    const data = { nodes: [a, b], links: [link] };

    animator.retarget(data, emptySelection(), styleService.defaults, hierarchy, styleService, 0);
    animator.step(FADE_MS);
    expect(animator.getNodeColor('b').a).toBeCloseTo(1, 3);

    const sel: GraphSelectionSnapshot = {
      ...emptySelection(),
      focusedNode: a,
      selectionIntensity: 1,
      highlightNodes: new Set(['a']),
    };
    animator.retarget(data, sel, styleService.defaults, hierarchy, styleService, 1000);
    animator.step(1000 + FADE_MS / 2);
    const midAlpha = animator.getNodeColor('b').a;
    expect(midAlpha).toBeLessThan(1);
    expect(midAlpha).toBeGreaterThan(styleService.defaults.opacities.unrelated);

    animator.step(1000 + FADE_MS);
    expect(animator.getNodeColor('b').a).toBeCloseTo(styleService.defaults.opacities.unrelated, 3);
    expect(animator.isAnimating).toBe(false);
  });

  it('keeps links faded until a specific node is selected, then activates only its links', () => {
    const styleService = new GraphStyleService();
    const hierarchy = new GraphHierarchyService(styleService);
    const style = styleService.defaults;

    const a: GraphNode = { id: 'e/a', subsystem: 'EDITOR', _levels: ['EDITOR'] };
    const b: GraphNode = { id: 'e/b', subsystem: 'EDITOR', _levels: ['EDITOR'] };
    const link: GraphLink = { source: a, target: b, relation: 'calls' };

    // Large parent cluster (> 2 child sub-clusters) selected: link stays faded, base width, 0 particles.
    const parentClusterSel: GraphSelectionSnapshot = {
      ...emptySelection(),
      focusedCluster: 'EDITOR',
      focusedClusterShowsLinks: false,
      selectionIntensity: 0.9,
      searchMatchingNodes: new Set(['e/a', 'e/b']),
    };
    expect(calculateLinkColor(link, parentClusterSel, style, hierarchy).a).toBeLessThanOrEqual(style.linkOpacities.idle);
    expect(calculateLinkWidth(link, parentClusterSel, style)).toBe(style.linkWidths.base);
    expect(calculateLinkParticles(link, parentClusterSel, style, hierarchy).count).toBe(0);

    // Compact cluster (<= 2 child sub-clusters) selected: internal links become active.
    const compactClusterSel: GraphSelectionSnapshot = {
      ...parentClusterSel,
      focusedClusterShowsLinks: true,
    };
    expect(calculateLinkColor(link, compactClusterSel, style, hierarchy).a).toBeGreaterThan(style.linkOpacities.idle);
    expect(calculateLinkWidth(link, compactClusterSel, style)).toBeGreaterThan(style.linkWidths.base);
    expect(calculateLinkParticles(link, compactClusterSel, style, hierarchy).count).toBe(style.particles.searchCount);

    // Node selected: its direct link becomes fully active.
    const nodeSel: GraphSelectionSnapshot = {
      ...emptySelection(),
      focusedNode: a,
      selectionIntensity: 1,
      highlightNodes: new Set(['e/a', 'e/b']),
      highlightLinks: new Set([link]),
    };
    expect(calculateLinkColor(link, nodeSel, style, hierarchy).a).toBeCloseTo(style.linkOpacities.focused, 3);
    expect(calculateLinkWidth(link, nodeSel, style)).toBeCloseTo(style.linkWidths.highlighted, 3);
    expect(calculateLinkParticles(link, nodeSel, style, hierarchy).count).toBe(style.particles.highlightedCount);
  });

  it('computes hierarchical node opacities when a cluster is focused', () => {
    const direct: GraphNode = { id: 'e/root', subsystem: 'EDITOR / ASSETS', _levels: ['EDITOR', 'ASSETS'] };
    const childL1: GraphNode = { id: 'e/a/exp', subsystem: 'EDITOR / ASSETS / EXPLORER', _levels: ['EDITOR', 'ASSETS', 'EXPLORER'] };
    const childL2: GraphNode = { id: 'e/a/exp/ui', subsystem: 'EDITOR / ASSETS / EXPLORER / UI', _levels: ['EDITOR', 'ASSETS', 'EXPLORER', 'UI'] };
    const sibling: GraphNode = { id: 'e/scene', subsystem: 'EDITOR / SCENE', _levels: ['EDITOR', 'SCENE'] };
    const unrelated: GraphNode = { id: 'core/a', subsystem: 'CORE', _levels: ['CORE'] };

    // Focused on L2 cluster EDITOR / ASSETS
    expect(clusterNodeOpacity(direct, 'EDITOR / ASSETS', 0.08)).toBe(1.0);
    expect(clusterNodeOpacity(childL1, 'EDITOR / ASSETS', 0.08)).toBe(0.5);
    expect(clusterNodeOpacity(childL2, 'EDITOR / ASSETS', 0.08)).toBe(0.25);
    expect(clusterNodeOpacity(sibling, 'EDITOR / ASSETS', 0.08)).toBe(0.25);
    expect(clusterNodeOpacity(unrelated, 'EDITOR / ASSETS', 0.08)).toBe(0.08);

    // Focused on L1 cluster EDITOR: other L1 clusters (CORE) are siblings -> 0.25
    expect(clusterNodeOpacity(unrelated, 'EDITOR', 0.08)).toBe(0.25);
  });
});
