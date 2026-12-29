import { vec2 } from 'gl-matrix';
import { Camera } from 'omega-game-engine';
import { GraphNode } from '../core/graph.model';
import { GraphVisualAnimator } from './graph-visual-state';

const CLICK_DRAG_THRESHOLD_PX = 5;

export interface GraphPickerCallbacks {
  onNodeClick: (node: GraphNode) => void;
  onBackgroundClick: () => void;
  onNodeHover: (node: GraphNode | null, clientX: number, clientY: number) => void;
  onUserInteract: () => void;
  isOverUi?: (clientX: number, clientY: number) => boolean;
}

/**
 * Exact CPU ray-sphere picker for graph nodes using Camera.screenToWorldRay.
 * Separates clicks from orbit/pan drags via a pixel movement threshold.
 */
export class GraphPicker {
  private nodes: GraphNode[] = [];
  private pointerDownPos: { x: number; y: number } | null = null;
  private lastHoveredId: string | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: Camera,
    private readonly animator: GraphVisualAnimator,
    private readonly callbacks: GraphPickerCallbacks,
  ) {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: true });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  setNodes(nodes: GraphNode[]): void {
    this.nodes = nodes;
  }

  dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
  }

  /** Finds the closest node sphere intersected by the ray at (clientX, clientY). */
  pickAt(clientX: number, clientY: number): GraphNode | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { origin, direction } = this.camera.screenToWorldRay(vec2.fromValues(sx, sy), rect.width, rect.height);

    const ox = origin[0],
      oy = origin[1],
      oz = origin[2];
    const dx = direction[0],
      dy = direction[1],
      dz = direction[2];

    let closestNode: GraphNode | null = null;
    let closestT = Infinity;

    for (const node of this.nodes) {
      if (typeof node.x !== 'number' || typeof node.y !== 'number' || typeof node.z !== 'number') continue;

      const radius = this.animator.getNodeRadius(node.id) * 1.15;
      const ocx = ox - node.x;
      const ocy = oy - node.y;
      const ocz = oz - node.z;

      const b = ocx * dx + ocy * dy + ocz * dz;
      const c = ocx * ocx + ocy * ocy + ocz * ocz - radius * radius;
      const disc = b * b - c;
      if (disc < 0) continue;

      const t = -b - Math.sqrt(disc);
      if (t > 0 && t < closestT) {
        closestT = t;
        closestNode = node;
      }
    }

    return closestNode;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.callbacks.isOverUi?.(e.clientX, e.clientY)) return;
    this.callbacks.onUserInteract();
    if (e.button === 0) {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.callbacks.isOverUi?.(e.clientX, e.clientY)) {
      if (this.lastHoveredId !== null) {
        this.lastHoveredId = null;
        this.callbacks.onNodeHover(null, e.clientX, e.clientY);
      }
      this.canvas.style.cursor = 'pointer';
      return;
    }
    if (e.buttons !== 0) {
      if (this.lastHoveredId !== null) {
        this.lastHoveredId = null;
        this.canvas.style.cursor = 'grabbing';
        this.callbacks.onNodeHover(null, e.clientX, e.clientY);
      }
      return;
    }

    const hit = this.pickAt(e.clientX, e.clientY);
    const hitId = hit?.id ?? null;
    this.canvas.style.cursor = hit ? 'pointer' : 'grab';

    if (hitId !== this.lastHoveredId || hit !== null) {
      this.lastHoveredId = hitId;
      this.callbacks.onNodeHover(hit, e.clientX, e.clientY);
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.button !== 0 || !this.pointerDownPos) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    this.pointerDownPos = null;
    this.canvas.style.cursor = 'grab';

    if (this.callbacks.isOverUi?.(e.clientX, e.clientY)) return;
    if (Math.hypot(dx, dy) > CLICK_DRAG_THRESHOLD_PX) return;

    const hit = this.pickAt(e.clientX, e.clientY);
    if (hit) {
      this.callbacks.onNodeClick(hit);
    } else {
      this.callbacks.onBackgroundClick();
    }
  };

  private onPointerLeave = (): void => {
    this.pointerDownPos = null;
    if (this.lastHoveredId !== null) {
      this.lastHoveredId = null;
      this.callbacks.onNodeHover(null, 0, 0);
    }
  };

  private onWheel = (): void => {
    this.callbacks.onUserInteract();
  };

  private onContextMenu = (e: MouseEvent): void => {
    // Prevent browser context menu when right-dragging to pan.
    e.preventDefault();
  };
}
