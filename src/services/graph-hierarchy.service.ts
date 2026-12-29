import { Injectable } from '@angular/core';
import { GraphNode, ClusterGroup, ColorRgb, GraphLink, ColorHexRgb } from '../core/graph.model';
import { layoutClusterHierarchy } from '../engine/cluster-packing';
import { GraphStyleService } from './graph-style.service';


@Injectable({
  providedIn: 'root'
})
export class GraphHierarchyService {
  constructor(private style: GraphStyleService) {}


  parseNodeLevels(node: GraphNode | null): string[] {
    if (!node) return ['CORE'];
    const rawId = String(node.id || '').trim();
    if (!rawId) return ['EXTERNAL'];

    if (rawId.startsWith('@external/')) {
      return ['EXTERNAL'];
    }

    const parts = rawId.split(/[\/#]/).filter(Boolean);
    while (parts.length > 1 && ['SRC'].includes(parts[0].toUpperCase())) {
      parts.shift();
    }

    if (parts.length > 1) {
      const lastPart = parts[parts.length - 1];
      if (/\.[a-z0-9]+$/i.test(lastPart) || lastPart.toLowerCase() === 'ts') {
        parts.pop();
      }
    }

    const cleanParts = parts
      .map(p => p.toUpperCase().replace(/\.(SPEC|COMPONENT|SERVICE|DIRECTIVE|MODEL|MODELS|INTERFACE|ENUM|HELPER|BEHAVIOUR)?\.?(TS|JS|HTML|SCSS|MD|FRAG|VERT|D)$/i, ''))
      .filter(Boolean);

    if (cleanParts.length === 0) return ['CORE'];
    return cleanParts.slice(0, 10);
  }

  /**
   * When every nested project file sits under the same top folder (e.g. all ids start with
   * `ai/`), that folder would be one cluster holding everything: drop it. Repeats while true.
   */
  private stripSharedRoot(nodes: GraphNode[]): void {
    const nested = nodes.filter(n => (n._tempLevels || []).length > 1 && n._tempLevels![0] !== 'EXTERNAL');
    while (nested.length) {
      const root = nested[0]._tempLevels![0];
      if (!nested.every(n => n._tempLevels!.length > 1 && n._tempLevels![0] === root)) return;
      nested.forEach(n => n._tempLevels!.shift());
    }
  }

  buildClusterGroups(nodes: GraphNode[], links: GraphLink[] = []): Record<string, ClusterGroup> {
    const clusterGroups: Record<string, ClusterGroup> = {};
    const hierarchy: Record<string, any> = {};

    nodes.forEach(node => {
      node._tempLevels = this.parseNodeLevels(node);
    });
    this.stripSharedRoot(nodes);

    let collapsing = true;
    while (collapsing) {
      collapsing = false;
      const pathCounts: Record<string, number> = {};

      nodes.forEach(n => {
        const path = (n._tempLevels || []).join(' / ');
        pathCounts[path] = (pathCounts[path] || 0) + 1;
      });

      nodes.forEach(n => {
        const path = (n._tempLevels || []).join(' / ');
        if (pathCounts[path] === 1) {
          if (n._tempLevels && n._tempLevels.length === 1 && n._tempLevels[0] === 'CORE') return;
          n._tempLevels?.pop();
          if (n._tempLevels && n._tempLevels.length === 0) n._tempLevels = ['CORE'];
          collapsing = true;
        }
      });
    }

    nodes.forEach(node => {
      const levels = node._tempLevels || ['CORE'];
      node._levels = levels;

      const leafKey = levels.join(' / ');
      node.subsystem = leafKey;

      for (let i = 1; i <= levels.length; i++) {
        const key = levels.slice(0, i).join(' / ');
        if (!clusterGroups[key]) {
          const arr = [] as unknown as ClusterGroup;
          arr.level = i;
          arr.shortName = levels[i - 1];
          arr.parentKey = i > 1 ? levels.slice(0, i - 1).join(' / ') : null;
          clusterGroups[key] = arr;
        }
        clusterGroups[key].push(node);
      }

      let currentObj = hierarchy;
      levels.forEach(lvl => {
        if (!currentObj[lvl]) {
          currentObj[lvl] = {};
        }
        currentObj = currentObj[lvl];
      });
    });

    this.calculateClusterCenters(clusterGroups, hierarchy, links);
    return clusterGroups;
  }

  calculateClusterCenters(
    clusterGroups: Record<string, ClusterGroup>,
    hierarchyObj: Record<string, any>,
    links: GraphLink[] = [],
  ): void {
    if (this.style.style.dag.enabled) return;
    layoutClusterHierarchy(clusterGroups, hierarchyObj, this.style.style.physics.orbits, links);
  }

  getNodeBaseColor(node: GraphNode): ColorRgb {
    const grp = (node.group || '').toLowerCase();
    if (grp === 'module' || grp === 'script') return this.style.nodeColor('module');
    if (grp === 'class' || grp === 'controller') return this.style.nodeColor('class');
    if (grp === 'function' || grp === 'utility' || grp === 'directive') return this.style.nodeColor('function');
    if (grp === 'service') return this.style.nodeColor('service');
    if (grp === 'interface' || grp === 'model') return this.style.nodeColor('interface');
    return this.style.nodeColor('default');
  }

  getLinkBaseColor(link: GraphLink): ColorRgb {
    const rel = (link.relation || '').toLowerCase();
    if (rel === 'imports') return this.style.linkColor('imports');
    if (rel === 'calls' || rel === 'extends') return this.style.linkColor('calls');
    if (rel === 'inherits' || rel === 'depends_on') return this.style.linkColor('inherits');
    if (rel === 'see' || rel === 'uses') return this.style.linkColor('uses');
    return this.style.linkColor('default');
  }

  getLevelColor(node: GraphNode): ColorHexRgb {
    const lvl = (node._levels || []).length;
    return this.style.levelColor(lvl);
  }
}