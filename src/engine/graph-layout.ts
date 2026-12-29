import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceRadial,
  forceX,
  forceY,
  forceZ,
} from 'd3-force-3d';
import { ClusterGroup, GraphData, GraphLink, GraphNode } from '../core/graph.model';
import { GraphStyleConfig } from '../services/graph-style.service';
import { getEndpointId } from './graph-visual-state';

const COOLDOWN_MS = 10000;
const VELOCITY_DECAY = 0.85;
const ALPHA_DECAY = 0.012;

/**
 * Starts every node near its cluster's centre instead of all at the origin, so the layout settles
 * with a short adjustment rather than a big explosion. Deterministic per node id, so the first
 * frames look the same on every load. Nodes that already have a position keep it.
 */
export function seedNodePositions(
  nodes: GraphNode[],
  groups: Record<string, ClusterGroup>,
  clusterGravity: GraphStyleConfig['physics']['clusterGravity'],
): void {
  const { stopRadiusBase, stopRadiusScale } = clusterGravity;
  for (const node of nodes) {
    if (typeof node.x === 'number' && typeof node.y === 'number' && typeof node.z === 'number') {
      continue;
    }
    let h = 2166136261;
    for (let i = 0; i < node.id.length; i++) {
      h = Math.imul(h ^ node.id.charCodeAt(i), 16777619);
    }
    const rand = () =>
      ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
    const grp = node.subsystem ? groups[node.subsystem] : undefined;
    const centre = grp?.targetCenter || { x: 0, y: 0, z: 0 };
    const radius = 0.6 * (stopRadiusBase + Math.sqrt(grp?.length || 1) * stopRadiusScale);
    const u = rand() * 2 - 1;
    const phi = rand() * Math.PI * 2;
    const r = radius * Math.cbrt(rand());
    const k = Math.sqrt(1 - u * u);
    node.x = centre.x + r * k * Math.cos(phi);
    node.y = centre.y + r * k * Math.sin(phi);
    node.z = centre.z + r * u;
  }
}

/**
 * Computes topological DAG depth per node (0 = roots with no incoming edges).
 * Cycles are broken gracefully by capping traversal at visited nodes.
 */
export function computeDagDepths(nodes: GraphNode[], links: GraphLink[]): Map<string, number> {
  const children = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const node of nodes) {
    children.set(node.id, []);
    inDegree.set(node.id, 0);
  }

  for (const link of links) {
    const sId = getEndpointId(link.source);
    const tId = getEndpointId(link.target);
    if (sId === tId || !children.has(sId) || !children.has(tId)) continue;
    children.get(sId)!.push(tId);
    inDegree.set(tId, (inDegree.get(tId) || 0) + 1);
  }

  const depths = new Map<string, number>();
  const queue: string[] = [];

  inDegree.forEach((deg, id) => {
    if (deg === 0) {
      depths.set(id, 0);
      queue.push(id);
    }
  });

  // If every node is part of a cycle, seed from the first node so layout still spreads.
  if (queue.length === 0 && nodes.length > 0) {
    depths.set(nodes[0].id, 0);
    queue.push(nodes[0].id);
  }

  let head = 0;
  while (head < queue.length) {
    const id = queue[head++];
    const nextDepth = (depths.get(id) ?? 0) + 1;
    for (const childId of children.get(id) || []) {
      const prev = depths.get(childId);
      if (prev === undefined || nextDepth > prev) {
        if (nextDepth <= nodes.length) {
          depths.set(childId, nextDepth);
          queue.push(childId);
        }
      }
    }
  }

  for (const node of nodes) {
    if (!depths.has(node.id)) depths.set(node.id, 0);
  }

  return depths;
}

/**
 * 3D force-directed layout powered by d3-force-3d, supporting hierarchical cluster gravity,
 * intra-cluster spacing, relation-aware link distances, and DAG layout modes.
 */
export class GraphLayout {
  private simulation: any = null;
  private data: GraphData | null = null;
  private validLinks: GraphLink[] = [];
  private groups: Record<string, ClusterGroup> = {};
  private style: GraphStyleConfig | null = null;
  private startTime = 0;
  private active = false;

  setData(data: GraphData, groups: Record<string, ClusterGroup>, style: GraphStyleConfig): void {
    this.data = data;
    this.groups = groups;
    this.style = style;

    const nodeIds = new Set(data.nodes.map((n) => n.id));
    this.validLinks = data.links.filter(
      (l) => nodeIds.has(getEndpointId(l.source)) && nodeIds.has(getEndpointId(l.target)),
    );

    seedNodePositions(data.nodes, groups, style.physics.clusterGravity);

    if (this.simulation) {
      this.simulation.stop();
    }

    this.simulation = forceSimulation(data.nodes, 3)
      .stop()
      .velocityDecay(VELOCITY_DECAY)
      .alphaDecay(ALPHA_DECAY)
      .force('link', forceLink(this.validLinks).id((d: GraphNode) => d.id))
      .force('charge', forceManyBody());

    this.applySettings(style, groups);
    this.reheat();
  }

  applySettings(style: GraphStyleConfig, groups?: Record<string, ClusterGroup>): void {
    this.style = style;
    if (groups) this.groups = groups;
    if (!this.simulation || !this.data) return;

    const { dag, physics } = style;

    // Clear any previous DAG forces before reconfiguring.
    this.simulation.force('dagRadial', null);
    this.simulation.force('dagX', null);
    this.simulation.force('dagY', null);
    this.simulation.force('dagZ', null);

    if (dag.enabled) {
      this.simulation.force('center', forceCenter());
      this.simulation.force('cluster', null);
      this.simulation.force('clusterSpacing', null);
      this.simulation.force('link')?.strength(0);
      this.simulation.force('charge')?.strength(-5000).distanceMax(Infinity);
      this.applyDagForces(dag.mode, dag.distance);
      return;
    }

    // Cluster targetCenters already anchor the layout around the origin; forceCenter()
    // would fight them whenever one cluster holds most of the nodes.
    this.simulation.force('center', null);

    const clusterAlpha = physics.clusterGravity.alpha;
    this.simulation.force('cluster', () => {
      const nodes = this.data?.nodes || [];
      for (const node of nodes) {
        if (typeof node.x !== 'number' || typeof node.y !== 'number' || typeof node.z !== 'number') continue;
        if (!node.subsystem) continue;

        const grp = this.groups[node.subsystem];
        if (!grp?.targetCenter) continue;

        const dx = grp.targetCenter.x - node.x;
        const dy = grp.targetCenter.y - node.y;
        const dz = grp.targetCenter.z - node.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist === 0) continue;

        const stopRadius =
          physics.clusterGravity.stopRadiusBase + Math.sqrt(grp.length) * physics.clusterGravity.stopRadiusScale;

        // Pull strongly outside stopRadius, and gently inside so orbit changes move large clusters too.
        const factor =
          dist > stopRadius
            ? ((dist - stopRadius) / dist) * clusterAlpha
            : 0.12 * clusterAlpha;
        node.vx = (node.vx || 0) + dx * factor;
        node.vy = (node.vy || 0) + dy * factor;
        node.vz = (node.vz || 0) + dz * factor;
      }
    });

    this.simulation.force('clusterSpacing', this.createClusterSpacingForce(physics.clusterSpacing));

    this.simulation
      .force('link')
      ?.links(this.validLinks)
      .distance((link: any) => {
        const sSub = link.source.subsystem;
        const tSub = link.target.subsystem;
        const sL1 = link.source._levels ? link.source._levels[0] : null;
        const tL1 = link.target._levels ? link.target._levels[0] : null;
        const sL2 =
          link.source._levels && link.source._levels.length > 1 ? link.source._levels.slice(0, 2).join(' / ') : null;
        const tL2 =
          link.target._levels && link.target._levels.length > 1 ? link.target._levels.slice(0, 2).join(' / ') : null;

        if (sSub === tSub) return physics.links.distance.internal;
        if (sL2 && sL2 === tL2) return physics.links.distance.l2Sibling;
        if (sL1 === tL1) return physics.links.distance.l1Sibling;
        return physics.links.distance.external;
      })
      .strength((link: any) => {
        const sSub = link.source.subsystem;
        const tSub = link.target.subsystem;
        const sL1 = link.source._levels ? link.source._levels[0] : null;
        const tL1 = link.target._levels ? link.target._levels[0] : null;

        if (sSub === tSub) return physics.links.strength.internal;
        if (sL1 === tL1) return physics.links.strength.l1Sibling;
        return physics.links.strength.external;
      });

    this.simulation
      .force('charge')
      ?.strength(physics.charge)
      .distanceMax(physics.chargeRange > 0 ? physics.chargeRange : Infinity);
  }

  reheat(): void {
    if (!this.simulation) return;
    this.simulation.alpha(1);
    this.startTime = performance.now();
    this.active = true;
  }

  /** Steps the simulation once if still cooling down. Returns true if positions updated. */
  tick(nowMs: number): boolean {
    if (!this.active || !this.simulation) return false;
    if (nowMs - this.startTime > COOLDOWN_MS || this.simulation.alpha() < this.simulation.alphaMin()) {
      this.active = false;
      return false;
    }
    this.simulation.tick();
    return true;
  }

  get isActive(): boolean {
    return this.active;
  }

  dispose(): void {
    this.simulation?.stop();
    this.simulation = null;
    this.data = null;
    this.validLinks = [];
    this.active = false;
  }

  private applyDagForces(mode: string, levelDistance: number): void {
    if (!this.data) return;
    const depths = computeDagDepths(this.data.nodes, this.validLinks);
    let maxDepth = 0;
    depths.forEach((d) => {
      if (d > maxDepth) maxDepth = d;
    });
    const dist = levelDistance || 50;
    const depthOf = (n: GraphNode) => depths.get(n.id) ?? 0;

    switch (mode) {
      case 'radialin':
        this.simulation.force('dagRadial', forceRadial((n: GraphNode) => (maxDepth - depthOf(n)) * dist).strength(0.8));
        break;
      case 'td':
        this.simulation.force('dagY', forceY((n: GraphNode) => (maxDepth / 2 - depthOf(n)) * dist).strength(0.8));
        break;
      case 'bu':
        this.simulation.force('dagY', forceY((n: GraphNode) => (depthOf(n) - maxDepth / 2) * dist).strength(0.8));
        break;
      case 'lr':
        this.simulation.force('dagX', forceX((n: GraphNode) => (depthOf(n) - maxDepth / 2) * dist).strength(0.8));
        break;
      case 'rl':
        this.simulation.force('dagX', forceX((n: GraphNode) => (maxDepth / 2 - depthOf(n)) * dist).strength(0.8));
        break;
      case 'zout':
        this.simulation.force('dagZ', forceZ((n: GraphNode) => (depthOf(n) - maxDepth / 2) * dist).strength(0.8));
        break;
      case 'zin':
        this.simulation.force('dagZ', forceZ((n: GraphNode) => (maxDepth / 2 - depthOf(n)) * dist).strength(0.8));
        break;
      case 'radialout':
      default:
        this.simulation.force('dagRadial', forceRadial((n: GraphNode) => depthOf(n) * dist).strength(0.8));
        break;
    }
  }

  private createClusterSpacingForce(spacing: GraphStyleConfig['physics']['clusterSpacing']) {
    return (alpha: number) => {
      if (!spacing || spacing.strength <= 0) return;
      const byCluster = new Map<string, GraphNode[]>();
      for (const node of this.data?.nodes || []) {
        if (!node.subsystem || typeof node.x !== 'number') continue;
        const list = byCluster.get(node.subsystem);
        if (list) list.push(node);
        else byCluster.set(node.subsystem, [node]);
      }
      byCluster.forEach((members) => {
        const n = members.length;
        if (n < 2) return;
        const min = spacing.base + Math.sqrt(n) * spacing.perSqrtNode;
        const k = spacing.strength * alpha * 0.5;
        for (let i = 0; i < n; i++) {
          const a = members[i];
          for (let j = i + 1; j < n; j++) {
            const b = members[j];
            let dx = b.x! - a.x!;
            let dy = b.y! - a.y!;
            let dz = b.z! - a.z!;
            let d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (d >= min) continue;
            if (d === 0) {
              dx = Math.random() - 0.5;
              dy = Math.random() - 0.5;
              dz = Math.random() - 0.5;
              d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
            }
            const push = ((min - d) / d) * k;
            a.vx = (a.vx || 0) - dx * push;
            a.vy = (a.vy || 0) - dy * push;
            a.vz = (a.vz || 0) - dz * push;
            b.vx = (b.vx || 0) + dx * push;
            b.vy = (b.vy || 0) + dy * push;
            b.vz = (b.vz || 0) + dz * push;
          }
        }
      });
    };
  }
}
