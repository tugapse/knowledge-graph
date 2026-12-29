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
  FogType,
  Light,
  PostProcessVolume,
  PostQuality,
  RenderQuality,
  Resources,
  Scene,
  SceneEntity,
  ToneMapping,
} from 'omega-game-engine';
import { ClusterGroup, GraphData, GraphNode } from '../core/graph.model';
import { GraphHierarchyService } from '../services/graph-hierarchy.service';
import { GraphStyleConfig, GraphStyleService, hexToRgb } from '../services/graph-style.service';
import { GraphCameraController, Vec3Like } from './graph-camera-controller';
import { GraphHaloLayer } from './graph-halo-layer';
import { GraphLayout } from './graph-layout';
import { GraphLinkLayer } from './graph-link-layer';
import { GraphNodeLayer } from './graph-node-layer';
import { GraphOmegaUi } from './graph-omega-ui';
import { GraphParticleLayer } from './graph-particle-layer';
import { GraphPicker } from './graph-picker';
import {
  EngineAntiAliasingMode,
  EngineQualityConfig,
  EngineQualityPreset,
  EngineToneMappingMode,
  PRESET_SPHERE_RESOLUTION,
} from './graph-quality';
import { GraphSceneHostCallbacks, IGraphSceneHost } from './graph-scene-host.token';
import { GraphSelectionSnapshot, GraphVisualAnimator } from './graph-visual-state';
import { GraphStarfieldLayer } from './graph-starfield-layer';

const QUALITY_MAP: Record<EngineQualityPreset, RenderQuality> = {
  low: RenderQuality.Low,
  medium: RenderQuality.Medium,
  high: RenderQuality.High,
  ultra: RenderQuality.Ultra,
};

const AA_MAP: Record<EngineAntiAliasingMode, AntiAliasing> = {
  none: AntiAliasing.None,
  fxaa: AntiAliasing.Fxaa,
  msaa: AntiAliasing.Msaa,
};

const TM_MAP: Record<EngineToneMappingMode, ToneMapping> = {
  none: ToneMapping.None,
  reinhard: ToneMapping.Reinhard,
  aces: ToneMapping.ACES,
};

function srgbToLinear(c: number): number {
  return Math.pow(Math.max(0, Math.min(1, c)), 2.2);
}

/**
 * Owns the omega-game-engine lifecycle (WebGL2 context, scene, lights, fog, post-processing,
 * instanced node/link/particle/halo/starfield layers, native Omega UI, d3-force-3d layout,
 * orbit camera, and picking).
 */
export class GraphSceneHost implements IGraphSceneHost {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private engine: Engine;
  private scene: Scene;
  private camera: Camera;
  private cameraController: GraphCameraController;
  private postVolume!: PostProcessVolume;
  private layout: GraphLayout;
  private animator: GraphVisualAnimator;
  private nodeLayer: GraphNodeLayer;
  private linkLayer: GraphLinkLayer;
  private particleLayer: GraphParticleLayer;
  private haloLayer: GraphHaloLayer;
  private starfieldLayer: GraphStarfieldLayer;
  private omegaUi: GraphOmegaUi;
  private picker: GraphPicker;
  private resizeObserver: ResizeObserver;

  private data: GraphData | null = null;
  private hoveredNode: GraphNode | null = null;
  private selection: GraphSelectionSnapshot = {
    focusedNode: null,
    focusedCluster: null,
    focusedClusterShowsLinks: false,
    selectionIntensity: 0,
    highlightNodes: new Set(),
    semiHighlightNodes: new Set(),
    rootClusterNodes: new Set(),
    highlightLinks: new Set(),
    searchMatchingNodes: new Set(),
  };

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private elapsedSeconds = 0;
  private geometryDirty = true;
  private disposed = false;
  private overlayPanning = false;
  private lastPanPos = { x: 0, y: 0 };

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
    this.scene.isRunning = true;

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

    // Three-point lighting + Post-processing
    this.setupLights();
    this.setupPostProcessing();

    // Instanced render layers
    this.animator = new GraphVisualAnimator();
    this.layout = new GraphLayout();
    this.starfieldLayer = new GraphStarfieldLayer(gl, this.scene);
    this.nodeLayer = new GraphNodeLayer(gl, this.scene, this.styleService.style.resolution);
    this.linkLayer = new GraphLinkLayer(gl, this.scene);
    this.particleLayer = new GraphParticleLayer(gl, this.scene);
    this.haloLayer = new GraphHaloLayer(gl, this.scene);

    // Native Omega Engine HUD + Quality panel
    this.omegaUi = new GraphOmegaUi(
      gl,
      this.scene,
      this.canvas,
      this.styleService.style.engine,
      (nextEngine, fromPreset) => this.handleUiQualityChange(nextEngine, fromPreset),
    );

    this.applyBackgroundAndFog(this.styleService.style.scene.background, this.styleService.style.engine);
    this.applyEngineQuality(this.styleService.style.engine);

    this.engine.loadScene(this.scene);

    this.picker = new GraphPicker(this.canvas, this.camera, this.animator, {
      onNodeClick: callbacks.onNodeClick,
      onBackgroundClick: callbacks.onBackgroundClick,
      onNodeHover: (node, clientX, clientY) => {
        if (this.hoveredNode?.id !== node?.id) {
          this.hoveredNode = node;
          this.geometryDirty = true;
        }
        callbacks.onNodeHover(node, clientX, clientY);
      },
      onUserInteract: () => this.cameraController.cancelFlight(),
      isOverUi: (x, y) => this.omegaUi.containsClientPoint(x, y),
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();

    // Handle wheel zoom and right/middle-drag pan globally over the viewport (including
    // over HTML cluster badges & node pills, and even when the canvas does not have focus).
    window.addEventListener('wheel', this.onGlobalWheel, { passive: false });
    window.addEventListener('mousedown', this.onGlobalMouseDown);
    window.addEventListener('mousemove', this.onGlobalMouseMove);
    window.addEventListener('mouseup', this.onGlobalMouseUp);
    window.addEventListener('contextmenu', this.onGlobalContextMenu);

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  setGraphData(data: GraphData, groups: Record<string, ClusterGroup>): void {
    this.data = data;
    this.hoveredNode = null;
    this.animator.clear();
    this.layout.setData(data, groups, this.styleService.style);
    this.cameraController.framePositions(data.nodes);
    this.picker.setNodes(data.nodes);
    this.retargetVisuals();
    this.geometryDirty = true;
  }

  setSelection(selection: GraphSelectionSnapshot): void {
    this.selection = selection;
    this.retargetVisuals();
  }

  applyStyle(style: GraphStyleConfig, rebuildLayout: boolean, groups?: Record<string, ClusterGroup>): void {
    this.applyBackgroundAndFog(style.scene.background, style.engine);
    this.applyEngineQuality(style.engine);
    this.omegaUi.setConfig(style.engine);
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
    const screen = this.cameraController.worldToScreen(x, y, z);
    if (!screen) return null;
    // Hide HTML badges/pills that would draw on top of the open Omega UI quality panel.
    if (this.omegaUi.isPanelOpen && this.omegaUi.containsCanvasPoint(screen.x, screen.y, 12)) {
      return null;
    }
    return screen;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('wheel', this.onGlobalWheel);
    window.removeEventListener('mousedown', this.onGlobalMouseDown);
    window.removeEventListener('mousemove', this.onGlobalMouseMove);
    window.removeEventListener('mouseup', this.onGlobalMouseUp);
    window.removeEventListener('contextmenu', this.onGlobalContextMenu);
    this.resizeObserver.disconnect();
    this.picker.dispose();
    this.cameraController.dispose();
    this.layout.dispose();
    this.engine.destroy();
    this.canvas.remove();
  }

  /** True when a DOM target belongs to a scrollable/interactive side panel rather than the 3D viewport. */
  private isInsidePanel(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return !!target.closest('.inspector-panel, .style-panel, .search-container, .hud-header, .hud-footer');
  }

  private onGlobalWheel = (e: WheelEvent): void => {
    if (this.isInsidePanel(e.target)) return;
    if (this.omegaUi.containsClientPoint(e.clientX, e.clientY)) return;
    const rect = this.container.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
    e.preventDefault();
    this.cameraController.zoomBy(e.deltaY);
  };

  private onGlobalMouseDown = (e: MouseEvent): void => {
    // Only handle right/middle pan started over HTML HUD labels (canvas handles its own directly).
    if (e.button !== 1 && e.button !== 2) return;
    if (e.target === this.canvas || this.isInsidePanel(e.target)) return;
    if (this.omegaUi.containsClientPoint(e.clientX, e.clientY)) return;
    const rect = this.container.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
    e.preventDefault();
    this.overlayPanning = true;
    this.lastPanPos = { x: e.clientX, y: e.clientY };
  };

  private onGlobalMouseMove = (e: MouseEvent): void => {
    if (!this.overlayPanning) return;
    const dx = e.clientX - this.lastPanPos.x;
    const dy = e.clientY - this.lastPanPos.y;
    this.lastPanPos = { x: e.clientX, y: e.clientY };
    this.cameraController.panBy(dx, dy);
  };

  private onGlobalMouseUp = (): void => {
    this.overlayPanning = false;
  };

  private onGlobalContextMenu = (e: MouseEvent): void => {
    if (e.target instanceof Element && e.target.closest('.hud-cluster-badge, .hud-floating-pill')) {
      e.preventDefault();
    }
  };

  private handleUiQualityChange(nextEngine: EngineQualityConfig, fromPreset: boolean): void {
    const current = this.styleService.style;
    const nextStyle: GraphStyleConfig = {
      ...current,
      engine: nextEngine,
      resolution: fromPreset ? PRESET_SPHERE_RESOLUTION[nextEngine.preset] : current.resolution,
    };
    this.styleService.update(nextStyle);
  }

  private setupLights(): void {
    const ambient = new Light('AmbientLight');
    ambient.color = new Color(0.22, 0.26, 0.34, 1);
    this.scene.addEntity(ambient);

    const keyLight = new DirectionalLight('KeyLight');
    keyLight.color = new Color(1.0, 1.0, 1.05, 1);
    keyLight.castShadows = false;
    keyLight.transform.setLocalPosition(240, 380, 320);
    keyLight.transform.lookAt([0, 0, 0]);
    this.scene.addEntity(keyLight);

    // Cool cyan rim light to separate spheres crisply from the deep-space backdrop.
    const rimLight = new DirectionalLight('RimLight');
    rimLight.color = new Color(0.22, 0.58, 0.88, 1);
    rimLight.castShadows = false;
    rimLight.transform.setLocalPosition(-280, -160, -260);
    rimLight.transform.lookAt([0, 0, 0]);
    this.scene.addEntity(rimLight);
  }

  private setupPostProcessing(): void {
    const postEntity = new SceneEntity('PostProcessing');
    const volume = new PostProcessVolume();
    volume.isGlobal = true;
    volume.bloom.enabled = true;
    volume.bloom.threshold = 0.68;
    volume.bloom.intensity = 0.45;
    volume.bloom.softness = 0.55;
    volume.bloom.scatter = 0.65;
    volume.vignette.enabled = true;
    volume.vignette.intensity = 0.14;
    volume.vignette.smoothness = 0.65;
    volume.vignette.roundness = 0.75;
    postEntity.addBehaviour(volume);
    this.scene.addEntity(postEntity);
    this.postVolume = volume;
  }

  private applyEngineQuality(cfg: EngineQualityConfig): void {
    this.scene.applyQuality(QUALITY_MAP[cfg.preset] ?? RenderQuality.High);
    const settings = this.scene.renderPipeline.settings;
    settings.shadowsEnabled = false;
    settings.antiAliasing = AA_MAP[cfg.antiAliasing] ?? AntiAliasing.Fxaa;
    settings.toneMapping = TM_MAP[cfg.toneMapping] ?? ToneMapping.ACES;
    settings.saturation.value = cfg.toneMapping === 'aces' ? 1.24 : 1.12;
    settings.contrast.value = 1.08;
    settings.renderScale.value = Math.max(0.5, Math.min(1.5, cfg.renderScale));
    settings.dynamicResolution = cfg.dynamicResolution;
    settings.postEffects = cfg.bloomEnabled
      ? cfg.preset === 'low' || cfg.preset === 'medium'
        ? PostQuality.Light
        : PostQuality.Full
      : PostQuality.Essential;

    this.postVolume.bloom.enabled = cfg.bloomEnabled;
    this.postVolume.bloom.intensity = cfg.bloomIntensity;
    this.postVolume.bloom.threshold = cfg.bloomThreshold;

    this.starfieldLayer.setEnabled(cfg.starfieldEnabled);
  }

  private applyBackgroundAndFog(hex: string, engineCfg: EngineQualityConfig): void {
    const { r, g, b } = hexToRgb(hex);
    const sr = r / 255;
    const sg = g / 255;
    const sb = b / 255;
    this.camera.background = [sr, sg, sb, 1];

    const fog = this.scene.sceneFog;
    fog.enabled = engineCfg.fogEnabled;
    fog.colorFromSky = false;
    fog.fogType = FogType.EXPONENTIAL;
    fog.density = engineCfg.fogDensity;
    fog.color = new Color(srgbToLinear(sr), srgbToLinear(sg), srgbToLinear(sb), 1);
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
    this.elapsedSeconds += dt;

    const moved = this.layout.tick(nowMs);
    const faded = this.animator.step(nowMs);

    this.cameraController.update(nowMs);

    if (this.data && (moved || faded || this.geometryDirty)) {
      this.nodeLayer.update(
        this.data.nodes,
        this.animator,
        this.selection.focusedNode?.id ?? null,
        this.hoveredNode?.id ?? null,
      );
      this.linkLayer.update(this.data.links, this.animator);
      this.geometryDirty = false;
    }

    if (this.data) {
      this.particleLayer.update(dt);
      this.haloLayer.update(this.selection.focusedNode, this.hoveredNode, this.animator, this.elapsedSeconds);
    }

    this.engine.update(dt);
    this.engine.render();
    this.omegaUi.updateStats(dt);

    this.rafId = requestAnimationFrame(this.frame);
  };
}
