import {
  Color,
  Mesh,
  RenderLayer,
  Scene,
  SceneEntity,
  SpherePrimitive,
  UnlitMaterial,
  UnlitShader,
} from 'omega-game-engine';
import { FULL_INSTANCE_FLOATS, FullInstancedRenderer, packFullInstance } from './full-instanced-renderer';

const STAR_COUNT = 260;

/**
 * Renders a subtle, deterministic deep-space starfield shell around the graph to give
 * immediate 3D spatial reference while orbiting without distracting from the nodes.
 */
export class GraphStarfieldLayer {
  private entity: SceneEntity;
  private renderer: FullInstancedRenderer;
  private buffer = new Float32Array(STAR_COUNT * FULL_INSTANCE_FLOATS);
  private enabled = true;

  constructor(gl: WebGL2RenderingContext, scene: Scene) {
    this.entity = new SceneEntity('GraphStarfield');
    this.renderer = new FullInstancedRenderer(gl);
    const mesh = new Mesh();
    mesh.meshData = new SpherePrimitive(1.0, 6, 4);
    this.renderer.mesh = mesh;

    const material = new UnlitMaterial();
    material.color = new Color(1, 1, 1, 1);
    this.renderer.shader = new UnlitShader(gl, material);
    this.renderer.renderLayer = RenderLayer.TRANSPARENT;
    this.renderer.enableBlend = true;
    this.renderer.writeToDephBuffer = false;
    this.renderer.transparentOrder = -10;

    this.populateStars();
    this.renderer.setInstances(this.buffer, STAR_COUNT);

    this.entity.addBehaviour(this.renderer);
    scene.addEntity(this.entity);
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.renderer.setInstances(this.buffer, enabled ? STAR_COUNT : 0);
  }

  private populateStars(): void {
    let seed = 0x51a7f1ed;
    const rand = () => {
      seed = Math.imul(seed ^ (seed >>> 15), 2246822507) ^ Math.imul(seed ^ (seed >>> 13), 3266489909);
      return (seed >>> 0) / 4294967296;
    };

    for (let i = 0; i < STAR_COUNT; i++) {
      const u = rand() * 2 - 1;
      const phi = rand() * Math.PI * 2;
      const dist = 2400 + rand() * 4200;
      const k = Math.sqrt(1 - u * u);

      const x = dist * k * Math.cos(phi);
      const y = dist * u;
      const z = dist * k * Math.sin(phi);
      const size = 2.0 + rand() * 4.5;

      // Subtle cool palette (deep cyan / pale slate / soft blue)
      const tint = rand();
      const r = tint < 0.35 ? 0.45 : tint < 0.7 ? 0.75 : 0.85;
      const g = tint < 0.35 ? 0.85 : tint < 0.7 ? 0.88 : 0.92;
      const b = 1.0;
      const a = 0.08 + rand() * 0.22;

      packFullInstance(this.buffer, i, x, y, z, 0, 0, 0, 1, size, size, size, r, g, b, a);
    }
  }
}
