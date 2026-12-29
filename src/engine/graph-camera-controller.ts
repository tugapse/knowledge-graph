import { vec3 } from 'gl-matrix';
import { Camera, CameraOrbitBehaviour } from 'omega-game-engine';
import { easeInOutCubic, lerp } from './graph-visual-state';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

interface CameraFlight {
  startMs: number;
  durationMs: number;
  fromTarget: Vec3Like;
  toTarget: Vec3Like;
  fromYaw: number;
  toYaw: number;
  fromPitch: number;
  toPitch: number;
  fromDist: number;
  toDist: number;
}

const DEFAULT_POS: Vec3Like = { x: 0, y: 0, z: 940 };
const DEFAULT_LOOK_AT: Vec3Like = { x: 0, y: 0, z: 0 };

function normalizeAngleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return from + d;
}

function positionToSpherical(pos: Vec3Like, lookAt: Vec3Like): { yaw: number; pitch: number; distance: number } {
  const dx = pos.x - lookAt.x;
  const dy = pos.y - lookAt.y;
  const dz = pos.z - lookAt.z;
  const distance = Math.max(1, Math.hypot(dx, dy, dz));
  const pitch = Math.asin(Math.max(-0.999, Math.min(0.999, dy / distance)));
  const yaw = Math.atan2(dx, dz);
  return { yaw, pitch, distance };
}

/**
 * Wraps omega-engine's CameraOrbitBehaviour with smooth fly-to transitions,
 * inspector-panel framing offset, and 3D-to-screen projection for HUD overlays.
 */
export class GraphCameraController {
  private flight: CameraFlight | null = null;
  private pendingFrameCheck: number | null = null;
  private readonly tmpWorld = vec3.create();
  private homePos: Vec3Like = { ...DEFAULT_POS };
  private homeLookAt: Vec3Like = { ...DEFAULT_LOOK_AT };
  private readonly wheelZoomSpeed = 0.0016;
  private readonly panSensitivity = 0.0018;
  private lastZoomMs = 0;
  private targetZoomDist = DEFAULT_POS.z;

  constructor(
    public readonly camera: Camera,
    public readonly orbit: CameraOrbitBehaviour,
    private readonly container: HTMLElement,
  ) {
    this.orbit.minDistance = 20;
    this.orbit.maxDistance = 16000;
    this.orbit.damping = 0.22;
    this.orbit.orbitSpeed = 0.0065;
    this.orbit.panSpeed = this.panSensitivity;
    // Zoom is handled directly by GraphCameraController.zoomBy so it always works
    // even after clicking HTML labels/inspector (when canvas loses focus).
    this.orbit.zoomSpeed = 0;
    this.orbit.setTarget(DEFAULT_LOOK_AT.x, DEFAULT_LOOK_AT.y, DEFAULT_LOOK_AT.z, true);
    this.orbit.setOrbit(0, 0, DEFAULT_POS.z, true);
  }

  /** Applies smooth exponential scroll-wheel zoom regardless of canvas focus or hovered labels. */
  zoomBy(deltaY: number): void {
    if (deltaY === 0) return;
    this.cancelFlight();
    const now = performance.now();
    const baseDist = now - this.lastZoomMs < 220 ? this.targetZoomDist : this.orbit.distance;
    const factor = Math.exp(deltaY * this.wheelZoomSpeed);
    this.targetZoomDist = Math.max(this.orbit.minDistance, Math.min(this.orbit.maxDistance, baseDist * factor));
    this.lastZoomMs = now;
    this.orbit.setOrbit(this.orbit.yaw, this.orbit.pitch, this.targetZoomDist, false);
  }

  /** Applies screen-space pan (used when right/middle-dragging starting over an HTML label). */
  panBy(dxPx: number, dyPx: number): void {
    if (dxPx === 0 && dyPx === 0) return;
    this.cancelFlight();
    const scale = this.orbit.distance * this.panSensitivity;
    const right = this.camera.transform.right;
    const up = this.camera.transform.up;
    const nx = this.orbit.target[0] + right[0] * dxPx * scale + up[0] * dyPx * scale;
    const ny = this.orbit.target[1] + right[1] * dxPx * scale + up[1] * dyPx * scale;
    const nz = this.orbit.target[2] + right[2] * dxPx * scale + up[2] * dyPx * scale;
    this.orbit.setTarget(nx, ny, nz, false);
  }

  /** Frames the given 3D positions so the entire graph fits comfortably on initial load. */
  framePositions(points: ReadonlyArray<{ x?: number; y?: number; z?: number }>): void {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let count = 0;
    for (const p of points) {
      if (typeof p.x !== 'number' || typeof p.y !== 'number' || typeof p.z !== 'number') continue;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
      count++;
    }
    if (count === 0) return;

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const radius = Math.max(120, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5);
    const halfFov = (this.camera.fieldOfView * Math.PI) / 360;
    const distance = Math.min(this.orbit.maxDistance * 0.8, Math.max(600, (radius / Math.sin(halfFov)) * 0.85));

    this.homeLookAt = { x: cx, y: cy, z: cz };
    this.homePos = { x: cx, y: cy, z: cz + distance };
    this.orbit.setTarget(cx, cy, cz, true);
    this.orbit.setOrbit(0, 0, distance, true);
  }

  reset(): void {
    this.flyTo(this.homePos, this.homeLookAt, 1000, false);
  }

  cancelFlight(): void {
    this.flight = null;
    if (this.pendingFrameCheck !== null) {
      cancelAnimationFrame(this.pendingFrameCheck);
      this.pendingFrameCheck = null;
    }
  }

  flyTo(pos: Vec3Like, lookAt: Vec3Like, durationMs = 1000, avoidPanel = false): void {
    this.cancelFlight();

    if (!avoidPanel) {
      this.startFlight(pos, lookAt, durationMs);
      return;
    }

    // The inspector panel may render a few frames after selection; wait briefly to measure it.
    let framesLeft = 15;
    const apply = () => {
      this.pendingFrameCheck = null;
      if (!document.querySelector('.inspector-panel') && framesLeft-- > 0) {
        this.pendingFrameCheck = requestAnimationFrame(apply);
        return;
      }
      const adjusted = this.offsetForInspector(pos, lookAt);
      this.startFlight(adjusted.pos, adjusted.lookAt, durationMs);
    };
    apply();
  }

  update(nowMs: number): void {
    if (!this.flight) return;
    const f = this.flight;
    const t = f.durationMs <= 0 ? 1 : Math.min(1, Math.max(0, (nowMs - f.startMs) / f.durationMs));
    const e = easeInOutCubic(t);

    const tx = lerp(f.fromTarget.x, f.toTarget.x, e);
    const ty = lerp(f.fromTarget.y, f.toTarget.y, e);
    const tz = lerp(f.fromTarget.z, f.toTarget.z, e);
    const yaw = lerp(f.fromYaw, f.toYaw, e);
    const pitch = lerp(f.fromPitch, f.toPitch, e);
    const dist = lerp(f.fromDist, f.toDist, e);

    this.orbit.setTarget(tx, ty, tz, true);
    this.orbit.setOrbit(yaw, pitch, dist, true);

    if (t >= 1) {
      this.flight = null;
    }
  }

  /**
   * Projects a 3D world point to 2D CSS pixel coordinates inside the viewport container.
   * Returns null if the point is behind the camera.
   */
  worldToScreen(x: number, y: number, z: number): { x: number; y: number } | null {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) return null;

    vec3.set(this.tmpWorld, x, y, z);
    const clip = this.camera.worldToClipPosition(this.tmpWorld);
    if (clip[3] <= 0.0001) return null;

    const screen = this.camera.worldToScreenPosition(this.tmpWorld, width, height);
    return { x: screen[0], y: screen[1] };
  }

  dispose(): void {
    this.cancelFlight();
  }

  private startFlight(pos: Vec3Like, lookAt: Vec3Like, durationMs: number): void {
    const dest = positionToSpherical(pos, lookAt);
    const toYaw = normalizeAngleDelta(this.orbit.yaw, dest.yaw);
    const clampedPitch = Math.max(this.orbit.minPitch, Math.min(this.orbit.maxPitch, dest.pitch));
    const clampedDist = Math.max(this.orbit.minDistance, Math.min(this.orbit.maxDistance, dest.distance));

    if (durationMs <= 0) {
      this.orbit.setTarget(lookAt.x, lookAt.y, lookAt.z, true);
      this.orbit.setOrbit(toYaw, clampedPitch, clampedDist, true);
      return;
    }

    this.flight = {
      startMs: performance.now(),
      durationMs,
      fromTarget: { x: this.orbit.target[0], y: this.orbit.target[1], z: this.orbit.target[2] },
      toTarget: { ...lookAt },
      fromYaw: this.orbit.yaw,
      toYaw,
      fromPitch: this.orbit.pitch,
      toPitch: clampedPitch,
      fromDist: this.orbit.distance,
      toDist: clampedDist,
    };
  }

  /**
   * Slides camera and look-at sideways so the target sits centred in the free area
   * left of the inspector panel instead of the full screen centre.
   */
  private offsetForInspector(pos: Vec3Like, lookAt: Vec3Like): { pos: Vec3Like; lookAt: Vec3Like } {
    const panel = document.querySelector('.inspector-panel') as HTMLElement | null;
    if (!panel) return { pos, lookAt };

    const viewRect = this.container.getBoundingClientRect();
    const panelLeft = panel.getBoundingClientRect().left - viewRect.left;
    const width = viewRect.width;
    const height = viewRect.height;
    if (panelLeft <= 0 || panelLeft >= width || height <= 0) return { pos, lookAt };

    // Leave a small visual margin (24px) left of the inspector edge so cluster badges don't clip.
    const usableRight = Math.max(0, panelLeft - 24);
    const shiftPx = width / 2 - usableRight / 2;
    const fx = lookAt.x - pos.x;
    const fy = lookAt.y - pos.y;
    const fz = lookAt.z - pos.z;
    const dist = Math.hypot(fx, fy, fz);
    if (dist === 0) return { pos, lookAt };

    const worldPerPx = (2 * dist * Math.tan((this.camera.fieldOfView * Math.PI) / 360)) / height;
    const shift = shiftPx * worldPerPx;

    // Screen-right = forward x worldUp (+Y).
    let rx = -fz;
    let ry = 0;
    let rz = fx;
    const rLen = Math.hypot(rx, ry, rz);
    if (rLen < 1e-6) return { pos, lookAt };
    rx /= rLen;
    rz /= rLen;

    return {
      pos: { x: pos.x + rx * shift, y: pos.y + ry * shift, z: pos.z + rz * shift },
      lookAt: { x: lookAt.x + rx * shift, y: lookAt.y + ry * shift, z: lookAt.z + rz * shift },
    };
  }
}
