import { vec3 } from 'gl-matrix';
import {
  FULL_INSTANCES,
  InstanceSource,
  Mesh,
  MeshData,
  MeshRendererBehaviour,
} from 'omega-game-engine';

export const FULL_INSTANCE_FLOATS = FULL_INSTANCES.floats; // 16

/**
 * Writes a single FULL_INSTANCES entry (16 floats):
 * position (x,y,z,0), quaternion (qx,qy,qz,qw), scale (sx,sy,sz,0), sRGB color (r,g,b,a).
 */
export function packFullInstance(
  out: Float32Array,
  index: number,
  px: number,
  py: number,
  pz: number,
  qx: number,
  qy: number,
  qz: number,
  qw: number,
  sx: number,
  sy: number,
  sz: number,
  r: number,
  g: number,
  b: number,
  a: number,
): void {
  const k = index * FULL_INSTANCE_FLOATS;
  out[k] = px;
  out[k + 1] = py;
  out[k + 2] = pz;
  out[k + 3] = 0;
  out[k + 4] = qx;
  out[k + 5] = qy;
  out[k + 6] = qz;
  out[k + 7] = qw;
  out[k + 8] = sx;
  out[k + 9] = sy;
  out[k + 10] = sz;
  out[k + 11] = 0;
  out[k + 12] = r;
  out[k + 13] = g;
  out[k + 14] = b;
  out[k + 15] = a;
}

/**
 * MeshRendererBehaviour variant that draws a single mesh many times using omega-engine's
 * FULL_INSTANCES layout (position, quaternion, 3D scale, RGBA color per instance).
 */
export class FullInstancedRenderer extends MeshRendererBehaviour {
  protected override _className = 'FullInstancedRenderer';

  public transparentOrder = 0;

  private data: Float32Array = new Float32Array(0);
  private total = 0;
  private buffer: WebGLBuffer | null = null;
  private uploaded = -1;
  private version = 0;
  private readonly localBounds = { center: vec3.create(), radius: 0 };
  private hasBounds = false;

  constructor(gl: WebGL2RenderingContext) {
    super(gl);
    this.castShadows = false;
    this.receiveShadows = false;
    this.inReflections = false;
  }

  setInstances(data: Float32Array, count: number): void {
    this.data = data;
    this.total = Math.max(0, Math.min(count, Math.floor(data.length / FULL_INSTANCE_FLOATS)));
    this.version++;
    this.recomputeBounds();
  }

  /** Replaces the underlying mesh geometry (e.g. when sphere resolution changes). */
  replaceMesh(meshData: MeshData): void {
    const mesh = new Mesh();
    mesh.meshData = meshData;
    this.mesh = mesh;
    if (this.shader && this.shader._shaderProgram) {
      this.shader.initBuffers(this._gl, meshData);
    }
    this.recomputeBounds();
  }

  override get isEmpty(): boolean {
    return this.total === 0;
  }

  override get drawOrder(): number {
    return this.transparentOrder;
  }

  override get deformationVersion(): number {
    return this.version;
  }

  override get instancing(): InstanceSource | null {
    const buffer = this.upload();
    return buffer ? { buffer, count: this.total, layout: FULL_INSTANCES } : null;
  }

  override worldBounds(out: { center: vec3; radius: number }): boolean {
    if (!this.hasBounds || !this.parent) return false;
    vec3.transformMat4(out.center, this.localBounds.center, this.parent.transform.modelMatrix);
    out.radius = this.localBounds.radius;
    return true;
  }

  protected override initializeShader(): void {
    if (this.shader && !this.shader.defines.includes('INSTANCED_FULL')) {
      this.shader.defines.push('INSTANCED_FULL');
    }
    super.initializeShader();
  }

  protected override issueDraw(): void {
    const shader = this.shader;
    const count = this.total;
    const buffer = this.upload();
    if (!shader || !count || !buffer || !shader._shaderProgram) return;
    this._gl.drawElementsInstanced(this.drawPrimitiveType, this.indexCount, shader.indexType, 0, count);
  }

  override destroy(): void {
    if (this.buffer) {
      this._gl.deleteBuffer(this.buffer);
      this.buffer = null;
    }
    super.destroy();
  }

  private upload(): WebGLBuffer | null {
    if (this.total === 0) return null;
    const gl = this._gl;
    if (!this.buffer) {
      this.buffer = gl.createBuffer();
    }
    if (this.uploaded !== this.version) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      const view = this.data.subarray(0, this.total * FULL_INSTANCE_FLOATS) as Float32Array<ArrayBuffer>;
      gl.bufferData(gl.ARRAY_BUFFER, view, gl.DYNAMIC_DRAW);
      this.uploaded = this.version;
    }
    return this.buffer;
  }

  private recomputeBounds(): void {
    if (this.total <= 0) {
      this.hasBounds = false;
      return;
    }
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity;
    let x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    let maxScale = 1;
    for (let i = 0; i < this.total; i++) {
      const k = i * FULL_INSTANCE_FLOATS;
      const x = this.data[k];
      const y = this.data[k + 1];
      const z = this.data[k + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
      const s = Math.max(Math.abs(this.data[k + 8]), Math.abs(this.data[k + 9]), Math.abs(this.data[k + 10]));
      if (s > maxScale) maxScale = s;
    }
    vec3.set(this.localBounds.center, (x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
    this.localBounds.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) * 0.5 + maxScale * 2;
    this.hasBounds = true;
  }
}
