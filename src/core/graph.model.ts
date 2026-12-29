export interface ColorHexRgb {
  hex: string;
  rgb: string;
}

export interface ColorRgb {
  r: number;
  g: number;
  b: number;
}

export interface NodeColorMap {
  module: ColorRgb;
  class: ColorRgb;
  function: ColorRgb;
  service: ColorRgb;
  interface: ColorRgb;
  default: ColorRgb;
  [key: string]: ColorRgb;
}

export interface LinkColorMap {
  imports: ColorRgb;
  calls: ColorRgb;
  inherits: ColorRgb;
  default: ColorRgb;
  [key: string]: ColorRgb;
}

/** One entry of the JARVIS symbols file (empty fields are dropped by the loader). */
export interface SymbolInfo {
  name: string;
  label: string;
  parent?: string;
  signature?: string;
  description?: string;
  params?: Record<string, string>;
  returns?: string;
  raises?: string[];
  side_effects?: string;
  calls?: string[];
  /** call name -> graph node id, for calls the loader resolved to another file. */
  call_targets?: Record<string, string>;
  docstring_drift?: string;
}

// Keep GraphNode compatible with whatever 3d-force-graph accepts
export interface GraphNode {
  id: string;
  name?: string;
  group?: string;
  subsystem?: string;
  connectionCount?: number;
  _levels?: string[];
  _tempLevels?: string[];
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  fx?: number;
  fy?: number;
  fz?: number;
  index?: number;
  signature?: string;
  source_path?: string;
  semantic_summary?: string;
  raw_markdown?: string;
  environment_variables?: string[];
  external_dependencies?: string[];
  has_side_effects?: boolean;
  symbols?: SymbolInfo[];
  symbol_count?: number;
  [key: string]: any;
}

export interface GraphLink {
  source: string | GraphNode | any;
  target: string | GraphNode | any;
  index?: number;
  relation?: string;
  /** Set by normalizeGraphData for dependencies found only in markdown docs. */
  inferred?: boolean;
  [key: string]: any;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

// Defined as type intersection so TypeScript permits array methods + custom properties
export type ClusterGroup = GraphNode[] & {
  level?: number;
  shortName?: string;
  parentKey?: string | null;
  targetCenter?: { x: number; y: number; z: number };
};

export interface GraphConfig {
  dag: {
    enabled: boolean;
    mode: string;
    distance: number;
  };
  colors: {
    levels: Record<number, ColorHexRgb>;
    nodes: NodeColorMap;
    links: LinkColorMap;
    opacities: {
      nodes: {
        focused: number;
        directNeighbor: number;
        sameCluster: number;
        sameRoot: number;
        unrelated: number;
      };
      links: {
        focused: number;
        internalCluster: number;
        siblingCluster: number;
        unrelated: number;
      };
    };
  };
  physics: {
    orbits: {
      base: Record<number, number>;
      scale: Record<number, number>;
    };
    clusterGravity: {
      alpha: number;
      stopRadiusBase: number;
      stopRadiusScale: number;
    };
    /**
     * Keeps nodes of the same cluster apart: no two closer than base + √(cluster size) × perSqrtNode,
     * so bigger clusters spread out more. strength = how hard overlaps are pushed apart (0 = off).
     */
    clusterSpacing: {
      base: number;
      perSqrtNode: number;
      strength: number;
    };
    links: {
      distance: {
        internal: number;
        l2Sibling: number;
        l1Sibling: number;
        external: number;
      };
      strength: {
        internal: number;
        l1Sibling: number;
        external: number;
      };
    };
    charge: number;
    /** How far the repulsion reaches (0 = everywhere). Short range spreads nodes without pushing clusters apart. */
    chargeRange: number;
  };
  camera: {
    badgeYOffset: Record<number, number>;
    baseDistance: Record<number, number>;
    distanceScale: number;
  };
  labels: {
    clusterMaxPills: number;
    globalMaxPills: number;
  };
}