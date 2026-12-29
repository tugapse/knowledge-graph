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
import { GraphLink, GraphNode } from '../core/graph.model';
import { GraphHierarchyService } from '../services/graph-hierarchy.service';
import { GraphStyleConfig } from '../services/graph-style.service';
import { FULL_INSTANCE_FLOATS, FullInstancedRenderer, packFullInstance } from './full-instanced-renderer';
import { GraphSelectionSnapshot, calculateLinkParticles } from './graph-visual-state';

interface ParticleTrack {
  link: GraphLink;
  count: number;
  radius: number;
  speed: number;
  r: number;
  g: number;
  b: number;
  a: number;
  phases: number[];
}

/**
 * Renders directional particles travelling along active graph links in a single instanced draw call.
 */
export class GraphParticleLayer {
  private entity: SceneEntity;
  private renderer: FullInstancedRenderer;
  private buffer = new Float32Array(0);
  private tracks: ParticleTrack[] = [];

  constructor(gl: WebGL2RenderingContext, scene: Scene) {
    this.entity = new SceneEntity('GraphParticles');
    this.renderer = new FullInstancedRenderer(gl);
    const mesh = new Mesh();
    mesh.meshData = new SpherePrimitive(0.5, 8, 6);
    this.renderer.mesh = mesh;

    const material = new UnlitMaterial();
    material.color = new Color(1, 1, 1, 1);
    this.renderer.shader = new UnlitShader(gl, material);
    this.renderer.renderLayer = RenderLayer.TRANSPARENT;
    this.renderer.enableBlend = true;
    this.renderer.writeToDephBuffer = false;
    this.renderer.transparentOrder = 1;

    this.entity.addBehaviour(this.renderer);
    scene.addEntity(this.entity);
  }

  /** Rebuilds the active particle tracks when data, selection or style changes. */
  rebuild(
    links: GraphLink[],
    sel: GraphSelectionSnapshot,
    style: GraphStyleConfig,
    hierarchy: GraphHierarchyService,
  ): void {
    const prevByLink = new Map<GraphLink, number[]>();
    for (const tr of this.tracks) {
      prevByLink.set(tr.link, tr.phases);
    }

    const next: ParticleTrack[] = [];
    for (const link of links) {
      const spec = calculateLinkParticles(link, sel, style, hierarchy);
      if (spec.count <= 0) continue;

      const prevPhases = prevByLink.get(link);
      const phases: number[] = [];
      for (let i = 0; i < spec.count; i++) {
        phases.push(prevPhases && i < prevPhases.length ? prevPhases[i] : i / spec.count);
      }

      const isIdle = sel.selectionIntensity === 0.0;
      const boost = isIdle ? 0.9 : 1.55;
      const radiusScale = isIdle ? 0.72 : 1.15;
      const alpha = isIdle ? 0.32 : 0.95;

      next.push({
        link,
        count: spec.count,
        radius: Math.max(0.25, spec.width * radiusScale),
        speed: spec.speed,
        r: (spec.color.r / 255) * boost,
        g: (spec.color.g / 255) * boost,
        b: (spec.color.b / 255) * boost,
        a: alpha,
        phases,
      });
    }
    this.tracks = next;
  }

  /** Advances particle positions along links and uploads the instance buffer. */
  update(deltaSeconds: number): void {
    let totalParticles = 0;
    for (const tr of this.tracks) totalParticles += tr.count;

    if (totalParticles === 0) {
      this.renderer.setInstances(this.buffer, 0);
      return;
    }

    const needed = totalParticles * FULL_INSTANCE_FLOATS;
    if (this.buffer.length < needed) {
      this.buffer = new Float32Array(needed);
    }

    // 3d-force-graph defines speed per 60fps frame; scale smoothly by dt.
    const stepScale = Math.min(deltaSeconds, 0.1) * 60;
    let written = 0;

    for (const tr of this.tracks) {
      const s = tr.link.source as GraphNode;
      const t = tr.link.target as GraphNode;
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
      const step = tr.speed * stepScale;

      for (let i = 0; i < tr.phases.length; i++) {
        let p = tr.phases[i] + step;
        p = p - Math.floor(p);
        tr.phases[i] = p;

        packFullInstance(
          this.buffer,
          written++,
          s.x + dx * p,
          s.y + dy * p,
          s.z + dz * p,
          0,
          0,
          0,
          1,
          tr.radius,
          tr.radius,
          tr.radius,
          tr.r,
          tr.g,
          tr.b,
          tr.a,
        );
      }
    }

    this.renderer.setInstances(this.buffer, written);
  }
}
