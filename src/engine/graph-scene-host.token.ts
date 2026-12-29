import { InjectionToken } from '@angular/core';
import { ClusterGroup, GraphData, GraphNode } from '../core/graph.model';
import { GraphHierarchyService } from '../services/graph-hierarchy.service';
import { GraphStyleConfig, GraphStyleService } from '../services/graph-style.service';
import { Vec3Like } from './graph-camera-controller';
import { GraphSelectionSnapshot } from './graph-visual-state';

export interface GraphSceneHostCallbacks {
  onNodeClick: (node: GraphNode) => void;
  onBackgroundClick: () => void;
  onNodeHover: (node: GraphNode | null, clientX: number, clientY: number) => void;
}

export interface IGraphSceneHost {
  setGraphData(data: GraphData, groups: Record<string, ClusterGroup>): void;
  setSelection(selection: GraphSelectionSnapshot): void;
  applyStyle(style: GraphStyleConfig, rebuildLayout: boolean, groups?: Record<string, ClusterGroup>): void;
  flyTo(pos: Vec3Like, lookAt: Vec3Like, durationMs: number, avoidPanel: boolean): void;
  resetCamera(): void;
  getScreenCoords(x: number, y: number, z: number): { x: number; y: number } | null;
  dispose(): void;
}

export type GraphSceneHostFactory = (
  container: HTMLElement,
  hierarchy: GraphHierarchyService,
  styleService: GraphStyleService,
  callbacks: GraphSceneHostCallbacks,
) => Promise<IGraphSceneHost>;

export const GRAPH_SCENE_HOST_FACTORY = new InjectionToken<GraphSceneHostFactory>(
  'GRAPH_SCENE_HOST_FACTORY',
  {
    providedIn: 'root',
    factory: () => async (container, hierarchy, styleService, callbacks) => {
      const { GraphSceneHost } = await import('./graph-scene-host');
      return new GraphSceneHost(container, hierarchy, styleService, callbacks);
    },
  },
);
