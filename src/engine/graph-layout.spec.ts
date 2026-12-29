import { describe, expect, it } from 'vitest';
import { GraphData } from '../core/graph.model';
import { GraphHierarchyService } from '../services/graph-hierarchy.service';
import { GraphStyleService } from '../services/graph-style.service';
import { GraphLayout, computeDagDepths, seedNodePositions } from './graph-layout';

describe('graph-layout', () => {
  it('seeds node positions deterministically near cluster centers', () => {
    const styleService = new GraphStyleService();
    const hierarchy = new GraphHierarchyService(styleService);
    const nodesA = [
      { id: 'src/a/one.ts', group: 'module' },
      { id: 'src/a/two.ts', group: 'class' },
    ];
    const nodesB = [
      { id: 'src/a/one.ts', group: 'module' },
      { id: 'src/a/two.ts', group: 'class' },
    ];
    const groupsA = hierarchy.buildClusterGroups(nodesA);
    const groupsB = hierarchy.buildClusterGroups(nodesB);

    seedNodePositions(nodesA, groupsA, styleService.defaults.physics.clusterGravity);
    seedNodePositions(nodesB, groupsB, styleService.defaults.physics.clusterGravity);

    expect(typeof (nodesA[0] as any).x).toBe('number');
    expect((nodesA[0] as any).x).toBe((nodesB[0] as any).x);
    expect((nodesA[0] as any).y).toBe((nodesB[0] as any).y);
    expect((nodesA[0] as any).z).toBe((nodesB[0] as any).z);
  });

  it('computes DAG depths and handles cycles safely', () => {
    const depths = computeDagDepths(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' },
      ],
    );
    expect(depths.get('a')).toBe(0);
    expect(depths.get('b')).toBe(1);
    expect(depths.get('c')).toBe(2);

    const cyclic = computeDagDepths(
      [{ id: 'x' }, { id: 'y' }],
      [
        { source: 'x', target: 'y' },
        { source: 'y', target: 'x' },
      ],
    );
    expect(cyclic.has('x')).toBe(true);
    expect(cyclic.has('y')).toBe(true);
  });

  it('ticks force simulation and resolves link endpoints', () => {
    const styleService = new GraphStyleService();
    const hierarchy = new GraphHierarchyService(styleService);
    const data: GraphData = {
      nodes: [
        { id: 'src/core/a.ts', group: 'module' },
        { id: 'src/core/b.ts', group: 'class' },
      ],
      links: [{ source: 'src/core/a.ts', target: 'src/core/b.ts', relation: 'imports' }],
    };
    const groups = hierarchy.buildClusterGroups(data.nodes);
    const layout = new GraphLayout();
    layout.setData(data, groups, styleService.defaults);

    expect(layout.isActive).toBe(true);
    expect(layout.tick(performance.now())).toBe(true);
    expect(typeof data.links[0].source).toBe('object');
    expect(typeof data.nodes[0].x).toBe('number');

    layout.dispose();
    expect(layout.isActive).toBe(false);
  });

  it('ignores orphan links whose endpoints do not exist in nodes', () => {
    const styleService = new GraphStyleService();
    const hierarchy = new GraphHierarchyService(styleService);
    const data: GraphData = {
      nodes: [{ id: 'src/core/a.ts', group: 'module' }],
      links: [{ source: 'src/core/a.ts', target: 'missing/node', relation: 'imports' }],
    };
    const groups = hierarchy.buildClusterGroups(data.nodes);
    const layout = new GraphLayout();

    expect(() => layout.setData(data, groups, styleService.defaults)).not.toThrow();
    expect(layout.isActive).toBe(true);
    expect(layout.tick(performance.now())).toBe(true);
    layout.dispose();
  });
});
