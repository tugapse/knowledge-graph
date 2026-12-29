import {
  BlendingDestinationFactor,
  BlendingSourceFactor,
  Color,
  Mesh,
  RenderLayer,
  Scene,
  SceneEntity,
  SpherePrimitive,
  UnlitMaterial,
  UnlitShader,
} from 'omega-game-engine';
import { GraphNode } from '../core/graph.model';
import { FULL_INSTANCE_FLOATS, FullInstancedRenderer, packFullInstance } from './full-instanced-renderer';
import { GraphVisualAnimator } from './graph-visual-state';

/**
 * Renders soft additive glow halos around the focused node and the currently hovered node.
 */
export class GraphHaloLayer {
  private entity: SceneEntity;
  private renderer: FullInstancedRenderer;
  private buffer = new Float32Array(8 * FULL_INSTANCE_FLOATS);

  constructor(gl: WebGL2RenderingContext, scene: Scene) {
    this.entity = new SceneEntity('GraphHalos');
    this.renderer = new FullInstancedRenderer(gl);
    const mesh = new Mesh();
    mesh.meshData = new SpherePrimitive(1.0, 16, 12);
    this.renderer.mesh = mesh;

    const material = new UnlitMaterial();
    material.color = new Color(1, 1, 1, 1);
    this.renderer.shader = new UnlitShader(gl, material);
    this.renderer.renderLayer = RenderLayer.TRANSPARENT;
    this.renderer.enableBlend = true;
    this.renderer.blendMode = {
      sourcefactor: BlendingSourceFactor.SRC_ALPHA,
      destfactor: BlendingDestinationFactor.ONE,
    };
    this.renderer.writeToDephBuffer = false;
    this.renderer.transparentOrder = 3;

    this.entity.addBehaviour(this.renderer);
    scene.addEntity(this.entity);
  }

  update(
    focusedNode: GraphNode | null,
    hoveredNode: GraphNode | null,
    animator: GraphVisualAnimator,
    timeSeconds: number,
  ): void {
    let count = 0;

    if (
      focusedNode &&
      typeof focusedNode.x === 'number' &&
      typeof focusedNode.y === 'number' &&
      typeof focusedNode.z === 'number'
    ) {
      const pulse = 1 + 0.08 * Math.sin(timeSeconds * 2.8);
      const baseR = animator.getNodeRadius(focusedNode.id);
      const innerR = baseR * 1.48 * pulse;
      const outerR = baseR * 2.05 * pulse;

      // Inner bright cyan-white aura
      packFullInstance(
        this.buffer,
        count++,
        focusedNode.x,
        focusedNode.y,
        focusedNode.z,
        0,
        0,
        0,
        1,
        innerR,
        innerR,
        innerR,
        0.55,
        0.95,
        1.15,
        0.22,
      );
      // Outer soft falloff aura
      packFullInstance(
        this.buffer,
        count++,
        focusedNode.x,
        focusedNode.y,
        focusedNode.z,
        0,
        0,
        0,
        1,
        outerR,
        outerR,
        outerR,
        0.15,
        0.85,
        1.0,
        0.09,
      );
    }

    if (
      hoveredNode &&
      hoveredNode.id !== focusedNode?.id &&
      typeof hoveredNode.x === 'number' &&
      typeof hoveredNode.y === 'number' &&
      typeof hoveredNode.z === 'number'
    ) {
      const baseR = animator.getNodeRadius(hoveredNode.id);
      const col = animator.getNodeColor(hoveredNode.id);
      const haloR = baseR * 1.65;

      packFullInstance(
        this.buffer,
        count++,
        hoveredNode.x,
        hoveredNode.y,
        hoveredNode.z,
        0,
        0,
        0,
        1,
        haloR,
        haloR,
        haloR,
        (col.r / 255) * 1.1,
        (col.g / 255) * 1.1,
        (col.b / 255) * 1.1,
        0.22,
      );
    }

    this.renderer.setInstances(this.buffer, count);
  }
}
