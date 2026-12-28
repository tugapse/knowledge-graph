import {
  AntiAliasing,
  Camera,
  CameraOrbitBehaviour,
  CanvasViewport,
  Color,
  DefaultResourceLoader,
  DependencyManager,
  DirectionalLight,
  Engine,
  Light,
  PostProcessVolume,
  Resources,
  Scene,
  SceneEntity,
} from 'omega-game-engine';
import { ClusterGroup, GraphData, GraphNode } from '../core/graph.model';
import { GraphHierarchyService } from '../services/graph-hierarchy.service';
import { GraphStyleConfig, GraphStyleService, hexToRgb } from '../services/graph-style.service';
import { GraphCameraController, Vec3Like } from './graph-camera-controller';
import { GraphLayout } from './graph-layout';
import { GraphLinkLayer } from './graph-link-layer';
import { GraphNodeLayer } from './graph-node-layer';
import { GraphParticleLayer } from './graph-particle-layer';
import { GraphPicker } from './graph-picker';
import { GraphSceneHostCallbacks, IGraphSceneHost } from './graph-scene-host.token';
import { GraphSelectionSnapshot, GraphVisualAnimator } from './graph-visual-state';

/**
 * Owns the omega-game-engine lifecycle (WebGL2 context, scene, lights, post-processing,
 * instanced node/link/particle layers, d3-force-3d layout, orbit camera, and picking).
 */
export class GraphSceneHost implements IGraphSceneHost {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private engine: Engine;
  private scene: Scene;
  private camera: Camera;
  private cameraController: GraphCameraController;
  private layout: GraphLayout;
  private animator: GraphVisualAnimator;
  private nodeLayer: GraphNodeLayer;
  private linkLayer: GraphLinkLayer;
  private particleLayer: GraphParticleLayer;
  private picker: GraphPicker;
  private resizeObserver: ResizeObserver;

  private data: GraphData | null = null;
  private selection: GraphSelectionSnapshot = {
    focusedNode: null,
    selectionIntensity: 0,
    highlightNodes: new Set(),
    semiHighlightNodes: new Set(),
    rootClusterNodes: new Set(),
    highlightLinks: new Set(),
    searchMatchingNodes: new Set(),
  };

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private geometryDirty = true;
  private disposed = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly hierarchy: GraphHierarchyService,
    private readonly styleService: GraphStyleService,
    callbacks: GraphSceneHostCallbacks,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';
    this.canvas.style.cursor = 'grab';
    this.container.appendChild(this.canvas);

    const gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) {
      throw new Error('WebGL 2 is required to render the knowledge graph.');
    }
    this.gl = gl;

    new DependencyManager().registerDependencies();
    Resources.setLoader(new DefaultResourceLoader(async (uri) => uri));
    Resources.for(gl);

    this.engine = new Engine();
    this.engine.initialize(this.canvas);

    this.scene = new Scene();
    this.scene.setGlRenderingContext(gl);
    this.scene.renderPipeline.settings.antiAliasing = AntiAliasing.Fxaa;

    // Camera + Orbit behaviour
    this.camera = new Camera();
    this.camera.name = 'GraphCamera';
    this.camera.isMain = true;
    this.camera.drawSkybox = false;
    this.camera.postProcessing = true;
    this.camera.fieldOfView = 45;
    this.camera.nearPlane = 1;
    this.camera.farPlane = 20000;

    const orbit = new CameraOrbitBehaviour();
    this.camera.addBehaviour(orbit);
    this.scene.addEntity(this.camera);
    Camera.setMainCamera(this.camera);

    this.cameraController = new GraphCameraController(this.camera, orbit, this.container);
    this.applyBackground(this.styleService.style.scene.background);

    // Soft three-point-style lighting for lit node spheres
    this.setupLights();
    this.setupPostProcessing();

    // Instanced render layers
    this.animator = new GraphVisualAnimator();
    this.layout = new GraphLayout();
    this.nodeLayer = new GraphNodeLayer(gl, this.scene, this.styleService.style.resolution);
    this.linkLayer = new GraphLinkLayer(gl, this.scene);
    this.particleLayer = new GraphParticleLayer(gl, this.scene);

    this.engine.loadScene(this.scene);

    this.picker = new GraphPicker(this.canvas, this.camera, this.animator, {
      onNodeClick: callbacks.onNodeClick,
      onBackgroundClick: callbacks.onBackgroundClick,
      onNodeHover: callbacks.onNodeHover,
      onUserInteract: () => this.cameraController.cancelFlight(),
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  setGraphData(data: GraphData, groups: Record<string, ClusterGroup>): void {
    this.data = data;
    this.animator.clear();
    this.layout.setData(data, groups, this.styleService.style);
    this.picker.setNodes(data.nodes);
    this.retargetVisuals();
    this.geometryDirty = true;
  }

  setSelection(selection: GraphSelectionSnapshot): void {
    this.selection = selection;
    this.retargetVisuals();
  }

  applyStyle(style: GraphStyleConfig, rebuildLayout: boolean, groups?: Record<string, ClusterGroup>): void {
    this.applyBackground(style.scene.background);
    this.nodeLayer.setResolution(style.resolution);
    if (rebuildLayout) {
      this.layout.applySettings(style, groups);
      this.layout.reheat();
    }
    this.retargetVisuals();
  }

  flyTo(pos: Vec3Like, lookAt: Vec3Like, durationMs: number, avoidPanel: boolean): void {
    this.cameraController.flyTo(pos, lookAt, durationMs, avoidPanel);
  }

  resetCamera(): void {
    this.cameraController.reset();
  }

  getScreenCoords(x: number, y: number, z: number): { x: number; y: number } | null {
    return this.cameraController.worldToScreen(x, y, z);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    this.picker.dispose();
    this.cameraController.dispose();
    this.layout.dispose();
    this.engine.destroy();
    this.canvas.remove();
  }

  private setupLights(): void {
    const ambient = new Light('AmbientLight');
    ambient.color = new Color(0.55, 0.62, 0.72, 1);
    this.scene.addEntity(ambient);

    const keyLight = new DirectionalLight('KeyLight');
    keyLight.color = new Color(1.0, 1.0, 1.0, 1);
    keyLight.castShadows = false;
    keyLight.transform.setLocalPosition(200, 350, 300);
    keyLight.transform.lookAt([0, 0, 0]);
    this.scene.addEntity(keyLight);

    const fillLight = new DirectionalLight('FillLight');
    fillLight.color = new Color(0.35, 0.5, 0.7, 1);
    fillLight.castShadows = false;
    fillLight.transform.setLocalPosition(-250, -180, -220);
    fillLight.transform.lookAt([0, 0, 0]);
    this.scene.addEntity(fillLight);
  }

  private setupPostProcessing(): void {
    const postEntity = new SceneEntity('PostProcessing');
    const volume = new PostProcessVolume();
    volume.isGlobal = true;
    volume.bloom.enabled = true;
    volume.bloom.threshold = 0.85;
    volume.bloom.intensity = 0.32;
    volume.bloom.scatter = 0.55;
    postEntity.addBehaviour(volume);
    this.scene.addEntity(postEntity);
  }

  private applyBackground(hex: string): void {
    const { r, g, b } = hexToRgb(hex);
    this.camera.background = [r / 255, g / 255, b / 255, 1];
  }

  private retargetVisuals(): void {
    if (!this.data) return;
    const style = this.styleService.style;
    this.animator.retarget(this.data, this.selection, style, this.hierarchy, this.styleService, performance.now());
    this.particleLayer.rebuild(this.data.links, this.selection, style, this.hierarchy);
    this.geometryDirty = true;
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(this.container.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.container.clientHeight * dpr));
    if (this.canvas.width === w && this.canvas.height === h) return;

    this.canvas.width = w;
    this.canvas.height = h;
    this.gl.viewport(0, 0, w, h);
    CanvasViewport.rendererWidth = w;
    CanvasViewport.rendererHeight = h;
    this.camera.aspectRatio = w / h;
    this.camera.updateProjectionMatrix();
  }

  private frame = (nowMs: number): void => {
    if (this.disposed) return;

    const dt = Math.min(0.1, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    const moved = this.layout.tick(nowMs);
    const faded = this.animator.step(nowMs);

    this.cameraController.update(nowMs);

    if (this.data && (moved || faded || this.geometryDirty)) {
      this.nodeLayer.update(this.data.nodes, this.animator, this.selection.focusedNode?.id ?? null);
      this.linkLayer.update(this.data.links, this.animator);
      this.geometryDirty = false;
    }

    if (this.data) {
      this.particleLayer.update(dt);
    }

    this.engine.update(dt);
    this.engine.render();

    this.rafId = requestAnimationFrame(this.frame);
  };
}
