import { describe, expect, it } from 'vitest';
import { GraphLink, GraphNode } from '../core/graph.model';
import { GraphHierarchyService } from '../services/graph-hierarchy.service';
import { GraphStyleService } from '../services/graph-style.service';
import {
  FADE_MS,
  GraphSelectionSnapshot,
  GraphVisualAnimator,
  calculateLinkParticles,
  calculateNodeRadius,
  nodeValToRadius,
} from './graph-visual-state';

const emptySelection = (): GraphSelectionSnapshot => ({
  focusedNode: null,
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
});
