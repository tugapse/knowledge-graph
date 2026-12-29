import { describe, expect, it } from 'vitest';
import { GraphHierarchyService } from '../services/graph-hierarchy.service';
import { GraphStyleService } from '../services/graph-style.service';

describe('cluster-packing', () => {
  it('separates many sibling sub-clusters without overlapping', () => {
    const styleService = new GraphStyleService();
    const hierarchy = new GraphHierarchyService(styleService);

    // Create a large parent cluster with 12 sub-clusters of varying sizes.
    const nodes: { id: string; group: string }[] = [];
    for (let s = 0; s < 12; s++) {
      const count = (s + 1) * 5;
      for (let i = 0; i < count; i++) {
        nodes.push({ id: `src/editor/sub${s}/file${i}.ts`, group: 'class' });
      }
    }
    // Plus a second nested top-level cluster so EDITOR is not stripped as shared root.
    for (let i = 0; i < 10; i++) {
      nodes.push({ id: `src/core/utils/util${i}.ts`, group: 'function' });
    }

    const groups = hierarchy.buildClusterGroups(nodes);
    const l2Keys = Object.keys(groups).filter((k) => groups[k].level === 2 && k.startsWith('EDITOR / '));
    expect(l2Keys.length).toBe(12);

    // Every pair of sibling sub-clusters must have non-trivial separation.
    let minPairDist = Infinity;
    for (let i = 0; i < l2Keys.length; i++) {
      const a = groups[l2Keys[i]].targetCenter!;
      for (let j = i + 1; j < l2Keys.length; j++) {
        const b = groups[l2Keys[j]].targetCenter!;
        const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        if (d < minPairDist) minPairDist = d;
      }
    }
    expect(minPairDist).toBeGreaterThan(100);
  });

  it('gives larger top-level clusters more distance from siblings than smaller ones', () => {
    const styleService = new GraphStyleService();
    const hierarchy = new GraphHierarchyService(styleService);

    const nodes: { id: string; group: string }[] = [];
    for (let i = 0; i < 200; i++) nodes.push({ id: `src/big/sub${i % 8}/f${i}.ts`, group: 'class' });
    for (let i = 0; i < 4; i++) nodes.push({ id: `src/small1/a/f${i}.ts`, group: 'function' });
    for (let i = 0; i < 4; i++) nodes.push({ id: `src/small2/a/f${i}.ts`, group: 'function' });

    const groups = hierarchy.buildClusterGroups(nodes);
    const big = groups['BIG'].targetCenter!;
    const s1 = groups['SMALL1'].targetCenter!;
    const s2 = groups['SMALL2'].targetCenter!;

    const distBigToSmall = Math.hypot(big.x - s1.x, big.y - s1.y, big.z - s1.z);
    const distSmallToSmall = Math.hypot(s2.x - s1.x, s2.y - s1.y, s2.z - s1.z);
    expect(distBigToSmall).toBeGreaterThan(distSmallToSmall);
  });

  it('places strongly connected sibling clusters closer than unconnected ones', () => {
    const styleService = new GraphStyleService();
    const hierarchy = new GraphHierarchyService(styleService);

    const nodes: { id: string; group: string }[] = [];
    for (const name of ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta']) {
      for (let i = 0; i < 6; i++) {
        nodes.push({ id: `src/app/${name}/f${i}.ts`, group: 'class' });
      }
    }
    for (let i = 0; i < 6; i++) nodes.push({ id: `src/other/sub/f${i}.ts`, group: 'class' });

    // Heavy links between alpha and zeta only.
    const links: { source: string; target: string }[] = [];
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) {
        links.push({ source: `src/app/alpha/f${i}.ts`, target: `src/app/zeta/f${j}.ts` });
      }
    }

    const groupsNoLinks = hierarchy.buildClusterGroups(structuredClone(nodes), []);
    const groupsWithLinks = hierarchy.buildClusterGroups(structuredClone(nodes), links);

    const dist = (g: typeof groupsNoLinks, a: string, b: string) => {
      const pa = g[a].targetCenter!;
      const pb = g[b].targetCenter!;
      return Math.hypot(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z);
    };

    const before = dist(groupsNoLinks, 'APP / ALPHA', 'APP / ZETA');
    const after = dist(groupsWithLinks, 'APP / ALPHA', 'APP / ZETA');
    expect(after).toBeLessThan(before);
  });
});
