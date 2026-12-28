import {
  Color,
  LitMaterial,
  LitShader,
  Mesh,
  RenderLayer,
  Scene,
  SceneEntity,
  SpherePrimitive,
} from 'omega-game-engine';
import { GraphNode } from '../core/graph.model';
import { FULL_INSTANCE_FLOATS, FullInstancedRenderer, packFullInstance } from './full-instanced-renderer';
import { GraphVisualAnimator } from './graph-visual-state';

const OPAQUE_THRESHOLD = 0.99;

/**
 * Renders all graph nodes using two FULL_INSTANCES draw calls:
 * one opaque batch (depth-writing) and one translucent batch (alpha-blended).
 */
export class GraphNodeLayer {
  private opaqueEntity: SceneEntity;
  private transparentEntity: SceneEntity;
  private opaqueRenderer: FullInstancedRenderer;
  private transparentRenderer: FullInstancedRenderer;

  private opaqueBuffer = new Float32Array(0);
  private transparentBuffer = new Float32Array(0);
  private currentResolution: number;

  constructor(gl: WebGL2RenderingContext, scene: Scene, initialResolution: number) {
    this.currentResolution = Math.max(4, Math.round(initialResolution));
    const sphereA = this.buildSphere(this.currentResolution);
    const sphereB = this.buildSphere(this.currentResolution);

    this.opaqueEntity = new SceneEntity('GraphNodesOpaque');
    this.opaqueRenderer = this.createRenderer(gl, sphereA, false);
    this.opaqueEntity.addBehaviour(this.opaqueRenderer);
    scene.addEntity(this.opaqueEntity);

    this.transparentEntity = new SceneEntity('GraphNodesTransparent');
    this.transparentRenderer = this.createRenderer(gl, sphereB, true);
    this.transparentEntity.addBehaviour(this.transparentRenderer);
    scene.addEntity(this.transparentEntity);
  }

  setResolution(resolution: number): void {
    const res = Math.max(4, Math.min(32, Math.round(resolution)));
    if (res === this.currentResolution) return;
    this.currentResolution = res;
    this.opaqueRenderer.replaceMesh(this.buildSphere(res));
    this.transparentRenderer.replaceMesh(this.buildSphere(res));
  }

  update(nodes: GraphNode[], animator: GraphVisualAnimator, focusedNodeId: string | null): void {
    const needed = nodes.length * FULL_INSTANCE_FLOATS;
    if (this.opaqueBuffer.length < needed) {
      this.opaqueBuffer = new Float32Array(needed);
      this.transparentBuffer = new Float32Array(needed);
    }

    let opaqueCount = 0;
    let transparentCount = 0;

    for (const node of nodes) {
      const x = node.x;
      const y = node.y;
      const z = node.z;
      if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number') continue;

      const color = animator.getNodeColor(node.id);
      const radius = animator.getNodeRadius(node.id);
      // Slight HDR boost on the focused node so subtle bloom makes it pop cleanly.
      const boost = focusedNodeId && node.id === focusedNodeId ? 1.25 : 1.0;
      const r = (color.r / 255) * boost;
      const g = (color.g / 255) * boost;
      const b = (color.b / 255) * boost;
      const a = color.a;

      if (a >= OPAQUE_THRESHOLD) {
        packFullInstance(this.opaqueBuffer, opaqueCount++, x, y, z, 0, 0, 0, 1, radius, radius, radius, r, g, b, 1);
      } else if (a > 0.005) {
        const linearAlpha = Math.pow(a, 1.6);
        packFullInstance(
          this.transparentBuffer,
          transparentCount++,
          x,
          y,
          z,
          0,
          0,
          0,
          1,
          radius,
          radius,
          radius,
          r,
          g,
          b,
          linearAlpha,
        );
      }
    }

    this.opaqueRenderer.setInstances(this.opaqueBuffer, opaqueCount);
    this.transparentRenderer.setInstances(this.transparentBuffer, transparentCount);
  }

  private buildSphere(resolution: number): SpherePrimitive {
    return new SpherePrimitive(1.0, resolution, resolution);
  }

  private createRenderer(
    gl: WebGL2RenderingContext,
    meshData: SpherePrimitive,
    transparent: boolean,
  ): FullInstancedRenderer {
    const renderer = new FullInstancedRenderer(gl);
    const mesh = new Mesh();
    mesh.meshData = meshData;
    renderer.mesh = mesh;

    const material = new LitMaterial();
    material.color = new Color(1, 1, 1, 1);
    material.roughness = 0.58;
    material.metallic = 0.05;
    material.specularStrength = 0.25;

    const shader = new LitShader(gl, material);
    renderer.shader = shader;

    if (transparent) {
      renderer.renderLayer = RenderLayer.TRANSPARENT;
      renderer.enableBlend = true;
      renderer.writeToDephBuffer = false;
      renderer.transparentOrder = 2;
    } else {
      renderer.renderLayer = RenderLayer.OPAQUE;
      renderer.enableBlend = false;
      renderer.writeToDephBuffer = true;
    }

    return renderer;
  }
}
