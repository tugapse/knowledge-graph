import { GraphConfig } from './graph.model';

/**
 * Camera framing for cluster focus. Everything users can tune (colors, sizes, labels, physics...)
 * lives in default-style.json instead, so the CLI can write it out as a project config file.
 */
export const DEFAULT_GRAPH_CONFIG: Pick<GraphConfig, 'camera'> = {
  camera: {
    badgeYOffset: { 1: 75, 2: 50, 3: 35, 4: 25, 5: 20, 6: 15, 7: 12, 8: 10, 9: 8, 10: 5 },
    baseDistance: { 1: 580, 2: 340, 3: 180, 4: 120, 5: 90, 6: 70, 7: 50, 8: 40, 9: 30, 10: 20 },
    distanceScale: 32
  }
};
