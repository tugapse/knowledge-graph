import { quat, vec3 } from 'gl-matrix';
import {
  Color,
  Mesh,
  RenderLayer,
  Scene,
  SceneEntity,
  UnlitMaterial,
  UnlitShader,
} from 'omega-game-engine';
import { GraphLink, GraphNode } from '../core/graph.model';
import { CylinderPrimitive } from './cylinder-primitive';
import { FULL_INSTANCE_FLOATS, FullInstancedRenderer, packFullInstance } from './full-instanced-renderer';
import { GraphVisualAnimator } from './graph-visual-state';

const UP = vec3.fromValues(0, 1, 0);
const tmpDir = vec3.create();
const tmpQuat = quat.create();

/** Scales linkWidth slider values so idle links are delicate while highlighted links stand out. */
const LINK_WIDTH_SCALE = 0.42;

/**
 * Renders all graph links as instanced cylinders oriented between their source and target nodes.
 */
export class GraphLinkLayer {
  private entity: SceneEntity;
  private renderer: FullInstancedRenderer;
  private buffer = new Float32Array(0);

  constructor(gl: WebGL2RenderingContext, scene: Scene) {
    this.entity = new SceneEntity('GraphLinks');
    this.renderer = new FullInstancedRenderer(gl);
    const mesh = new Mesh();
    mesh.meshData = new CylinderPrimitive(0.5, 1.0, 6);
    this.renderer.mesh = mesh;

    const material = new UnlitMaterial();
    material.color = new Color(1, 1, 1, 1);
    this.renderer.shader = new UnlitShader(gl, material);
    this.renderer.renderLayer = RenderLayer.TRANSPARENT;
    this.renderer.enableBlend = true;
    this.renderer.enableCullFace = false;
    this.renderer.writeToDephBuffer = false;
    this.renderer.transparentOrder = 0;

    this.entity.addBehaviour(this.renderer);
    scene.addEntity(this.entity);
  }

  update(links: GraphLink[], animator: GraphVisualAnimator): void {
    const needed = links.length * FULL_INSTANCE_FLOATS;
    if (this.buffer.length < needed) {
      this.buffer = new Float32Array(needed);
    }

    let count = 0;
    for (const link of links) {
      const s = link.source as GraphNode;
      const t = link.target as GraphNode;
      if (
        !s ||
        !t ||
        typeof s.x !== 'number' ||
        typeof s.y !== 'number' ||
        typeof s.z !== 'number' ||
        typeof t.x !== 'number' ||
        typeof t.y !== 'number' ||
        typeof t.z !== 'number'
      ) {
        continue;
      }

      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const dz = t.z - s.z;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-4) continue;

      const color = animator.getLinkColor(link);
      if (color.a <= 0.005) continue;

      // Gamma curve: keeps low idle opacities very subtle over dense graphs while preserving full brightness at 1.0.
      const linearAlpha = Math.pow(color.a, 1.85);
      const width = Math.max(0.1, animator.getLinkWidth(link) * LINK_WIDTH_SCALE);
      vec3.set(tmpDir, dx / len, dy / len, dz / len);
      quat.rotationTo(tmpQuat, UP, tmpDir);

      packFullInstance(
        this.buffer,
        count++,
        (s.x + t.x) * 0.5,
        (s.y + t.y) * 0.5,
        (s.z + t.z) * 0.5,
        tmpQuat[0],
        tmpQuat[1],
        tmpQuat[2],
        tmpQuat[3],
        width,
        len,
        width,
        color.r / 255,
        color.g / 255,
        color.b / 255,
        linearAlpha,
      );
    }

    this.renderer.setInstances(this.buffer, count);
  }
}
