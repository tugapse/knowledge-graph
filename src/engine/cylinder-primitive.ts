import { vec2, vec3 } from 'gl-matrix';
import { MeshData } from 'omega-game-engine';

/**
 * Open-ended unit cylinder along the Y axis: height 1 (from y = -0.5 to +0.5), radius 0.5.
 * Designed for instanced graph links scaled by (diameter, length, diameter).
 */
export class CylinderPrimitive extends MeshData {
  constructor(radius = 0.5, height = 1.0, radialSegments = 6) {
    const vertices: vec3[] = [];
    const normals: vec3[] = [];
    const uvs: vec2[] = [];
    const indices: number[] = [];

    const halfH = height * 0.5;
    const segs = Math.max(3, Math.floor(radialSegments));

    for (let ring = 0; ring <= 1; ring++) {
      const y = ring === 0 ? -halfH : halfH;
      const v = ring;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const theta = u * Math.PI * 2;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);

        vertices.push([radius * cos, y, radius * sin]);
        normals.push([cos, 0, sin]);
        uvs.push([u, v]);
      }
    }

    const row = segs + 1;
    for (let i = 0; i < segs; i++) {
      const b0 = i;
      const b1 = i + 1;
      const t0 = row + i;
      const t1 = row + i + 1;

      indices.push(b0, t0, b1);
      indices.push(b1, t0, t1);
    }

    super(vertices, normals, uvs, indices);
  }
}
