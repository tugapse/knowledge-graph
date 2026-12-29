import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import DEFAULT_STYLE from '../core/default-style.json';
import { ColorHexRgb, ColorRgb, GraphConfig } from '../core/graph.model';
import { EngineQualityConfig } from '../engine/graph-quality';

export type NodeTypeKey = 'module' | 'class' | 'function' | 'service' | 'interface' | 'default';
export type LinkTypeKey = 'imports' | 'calls' | 'inherits' | 'uses' | 'default';

/**
 * Every user-tunable setting of the graph: appearance (nodes, links, labels, scene)
 * plus physics/layout. Colors are stored as hex. Persisted to localStorage.
 */
export interface GraphStyleConfig {
  ui: {
    /** Normal text size of the panels in px; the whole type scale derives from it. */
    textSize: number;
  };
  engine: EngineQualityConfig;
  scene: {
    background: string;
    focusedNodeColor: string;
  };
  nodeColors: Record<NodeTypeKey, string>;
  levelColors: Record<number, string>;
  sizes: {
    focused: number;
    highlighted: number;
    semiHighlighted: number;
    searchMatch: number;
    module: number;
    default: number;
  };
  resolution: number;
  opacities: {
    sameCluster: number;
    sameRoot: number;
    unrelated: number;
  };
  linkColors: Record<LinkTypeKey, string>;
  linkOpacities: {
    idle: number;
    focused: number;
    internalCluster: number;
    siblingCluster: number;
    unrelated: number;
  };
  linkWidths: {
    base: number;
    highlighted: number;
    searchMatch: number;
  };
  particles: {
    idleCount: number;
    highlightedCount: number;
    searchCount: number;
    width: number;
    highlightedWidth: number;
    speed: number;
    highlightedSpeed: number;
  };
  labels: {
    pillFontSize: number;
    badgeFontSize: number;
    activeScale: number;
    activeOpacity: number;
    childOpacity: number;
    fadedOpacity: number;
    maxPills: number;
  };
  dag: GraphConfig['dag'];
  physics: GraphConfig['physics'];
}

/** @deprecated kept for older imports; use GraphStyleConfig. */
export type NodeStyleConfig = GraphStyleConfig;

const STORAGE_KEY = 'kg.nodeStyle.v2';
/** Older saves: everything carries over except link opacity/width, whose defaults got brighter. */
const LEGACY_STORAGE_KEYS = ['kg.nodeStyle.v1'];

export const hexToRgb = (hex: string): ColorRgb => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0x64748b;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};

/** The built-in defaults live in default-style.json, which `run.sh --init-config` also writes out. */
function buildDefaults(): GraphStyleConfig {
  return structuredClone(DEFAULT_STYLE as unknown as GraphStyleConfig);
}

/** Deep-merge saved values over defaults so settings added later still get a value. */
function mergeDeep<T>(base: T, patch: unknown): T {
  if (typeof base !== 'object' || base === null || typeof patch !== 'object' || patch === null) {
    return (patch !== undefined && typeof patch === typeof base ? patch : base) as T;
  }
  const out: any = { ...base };
  Object.keys(base as object).forEach(k => {
    out[k] = mergeDeep((base as any)[k], (patch as any)[k]);
  });
  return out;
}

/** The parts of `value` that differ from `base` (undefined when nothing does). */
function diffDeep(value: unknown, base: unknown): unknown {
  if (typeof value === 'object' && value !== null && typeof base === 'object' && base !== null) {
    const out: Record<string, unknown> = {};
    Object.keys(value as object).forEach(k => {
      const d = diffDeep((value as any)[k], (base as any)[k]);
      if (d !== undefined) out[k] = d;
    });
    return Object.keys(out).length ? out : undefined;
  }
  return value === base ? undefined : value;
}

@Injectable({ providedIn: 'root' })
export class GraphStyleService {
  /**
   * What "reset" goes back to: the built-in defaults with the server's config file
   * (`--config`) merged over them. Only the user's changes from these are saved.
   */
  defaults = buildDefaults();

  private styleSub = new BehaviorSubject<GraphStyleConfig>(this.load());
  readonly style$: Observable<GraphStyleConfig> = this.styleSub.asObservable();

  // Resolved (rgb) caches, rebuilt on every change — read in hot render paths.
  private nodeRgb!: Record<NodeTypeKey, ColorRgb>;
  private linkRgb!: Record<LinkTypeKey, ColorRgb>;
  private levelHexRgb!: Record<number, ColorHexRgb>;

  constructor() {
    this.resolve(this.styleSub.value);
  }

  get style(): GraphStyleConfig {
    return this.styleSub.value;
  }

  update(next: GraphStyleConfig): void {
    this.resolve(next);
    this.styleSub.next(next);
    this.save(next);
  }

  reset(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
      LEGACY_STORAGE_KEYS.forEach(k => localStorage.removeItem(k));
    } catch {
      /* storage unavailable */
    }
    const fresh = structuredClone(this.defaults);
    this.resolve(fresh);
    this.styleSub.next(fresh);
  }

  /**
   * Applies the config file the server was started with: its values become the defaults, and
   * the settings changed in this browser's style panel stay on top of them.
   */
  applyFileDefaults(patch: unknown): void {
    if (!patch || typeof patch !== 'object' || !Object.keys(patch).length) return;
    const userChanges = diffDeep(this.styleSub.value, this.defaults);
    this.defaults = mergeDeep(buildDefaults(), patch);
    const next = mergeDeep(this.defaults, userChanges);
    this.resolve(next);
    this.styleSub.next(next);
  }

  nodeColor(type: NodeTypeKey): ColorRgb {
    return this.nodeRgb[type];
  }

  linkColor(type: LinkTypeKey): ColorRgb {
    return this.linkRgb[type];
  }

  levelColor(level: number): ColorHexRgb {
    return this.levelHexRgb[level] || this.levelHexRgb[10];
  }

  private resolve(s: GraphStyleConfig): void {
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--ui-text', `${s.ui.textSize}px`);
    }

    this.nodeRgb = {} as Record<NodeTypeKey, ColorRgb>;
    (Object.keys(s.nodeColors) as NodeTypeKey[]).forEach(k => (this.nodeRgb[k] = hexToRgb(s.nodeColors[k])));

    this.linkRgb = {} as Record<LinkTypeKey, ColorRgb>;
    (Object.keys(s.linkColors) as LinkTypeKey[]).forEach(k => (this.linkRgb[k] = hexToRgb(s.linkColors[k])));

    this.levelHexRgb = {};
    Object.entries(s.levelColors).forEach(([lvl, hex]) => {
      const { r, g, b } = hexToRgb(hex);
      this.levelHexRgb[+lvl] = { hex, rgb: `${r}, ${g}, ${b}` };
    });
  }

  private load(): GraphStyleConfig {
    const defaults = buildDefaults();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return mergeDeep(defaults, JSON.parse(raw));
      for (const key of LEGACY_STORAGE_KEYS) {
        const legacy = localStorage.getItem(key);
        if (!legacy) continue;
        const parsed = JSON.parse(legacy);
        delete parsed.linkOpacities;
        delete parsed.linkWidths;
        const migrated = mergeDeep(defaults, parsed);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        localStorage.removeItem(key);
        return migrated;
      }
      return defaults;
    } catch {
      return defaults;
    }
  }

  /** Only what differs from the defaults is kept, so later default / config file changes still apply. */
  private save(s: GraphStyleConfig): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(diffDeep(s, this.defaults) ?? {}));
    } catch {
      /* storage unavailable or full — style still applies for this session */
    }
  }
}
