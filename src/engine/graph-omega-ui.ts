import {
  Color,
  Font,
  Scene,
  SceneEntity,
  UiAppear,
  UiButton,
  UiCanvas,
  UiFactory,
  UiKind,
  UiLayout,
  UiPanel,
  UiRect,
  UiSlider,
  UiText,
  UiToggle,
} from 'omega-game-engine';
import {
  EngineAntiAliasingMode,
  EngineQualityConfig,
  EngineQualityPreset,
  EngineToneMappingMode,
  presetConfig,
} from './graph-quality';

const BG_DARK = new Color(0.012, 0.055, 0.11, 0.92);
const BG_PANEL = new Color(0.016, 0.068, 0.135, 0.94);
const BG_PANEL_END = new Color(0.008, 0.032, 0.07, 0.96);
const BG_BTN = new Color(0.03, 0.11, 0.2, 0.85);
const BG_BTN_ACTIVE = new Color(0.0, 0.48, 0.62, 0.95);
const BORDER_CYAN = new Color(0.0, 0.94, 1.0, 0.55);
const BORDER_SUBTLE = new Color(0.0, 0.94, 1.0, 0.24);
const TEXT_CYAN = new Color(0.0, 0.94, 1.0, 1.0);
const TEXT_LIGHT = new Color(0.9, 0.95, 1.0, 1.0);
const TEXT_MUTED = new Color(0.58, 0.68, 0.78, 1.0);
const TOGGLE_OFF = new Color(0.12, 0.2, 0.3, 1.0);
const TOGGLE_ON = new Color(0.0, 0.78, 0.9, 1.0);

interface StyledButton {
  entity: SceneEntity;
  panel: UiPanel;
  text: UiText;
}

/**
 * Native omega-game-engine UI overlay (UiCanvas):
 * - Bottom-right live quality & FPS badge
 * - Collapsible floating Engine Quality panel (presets, AA, tone mapping, bloom, fog, starfield, render scale)
 */
export class GraphOmegaUi {
  private canvasEntity: SceneEntity;
  private uiCanvas: UiCanvas;
  private panelEntity!: SceneEntity;
  private pillText!: UiText;
  private statsText!: UiText;
  private bloomValueText!: UiText;
  private scaleValueText!: UiText;

  private presetButtons = new Map<EngineQualityPreset, StyledButton>();
  private aaButtons = new Map<EngineAntiAliasingMode, StyledButton>();
  private tmButtons = new Map<EngineToneMappingMode, StyledButton>();

  private bloomToggle!: UiToggle;
  private bloomSlider!: UiSlider;
  private fogToggle!: UiToggle;
  private starfieldToggle!: UiToggle;
  private scaleSlider!: UiSlider;
  private dynResToggle!: UiToggle;

  private currentConfig: EngineQualityConfig;
  private syncing = false;
  private panelOpen = false;
  private smoothedFps = 60;
  private statsTimer = 0;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly scene: Scene,
    private readonly htmlCanvas: HTMLCanvasElement,
    initialConfig: EngineQualityConfig,
    private readonly onConfigChange: (next: EngineQualityConfig, fromPreset: boolean) => void,
  ) {
    this.currentConfig = { ...initialConfig };

    this.canvasEntity = UiFactory.canvas(gl, 'GraphOmegaUi');
    this.uiCanvas = this.canvasEntity.getBehaviour(UiCanvas)!;
    this.uiCanvas.scaling = 'constant';
    this.uiCanvas.order = 5;
    this.uiCanvas.safeArea = false;
    scene.addEntity(this.canvasEntity);

    this.buildBottomPill();
    this.buildQualityPanel();
    this.syncControls();
    this.warmupGlyphs();
  }

  /** Syncs UI controls when settings change externally (e.g. reset or localStorage). */
  setConfig(config: EngineQualityConfig): void {
    this.currentConfig = { ...config };
    this.syncControls();
  }

  /** Opens or closes the Engine Quality panel programmatically. */
  setPanelOpen(open: boolean): void {
    this.panelOpen = open;
    this.panelEntity.active = open;
  }

  get isPanelOpen(): boolean {
    return this.panelOpen;
  }

  /** Updates live FPS and pipeline stats labels (throttled to ~4 Hz). */
  updateStats(dtSeconds: number): void {
    if (dtSeconds > 0.0001) {
      const instant = 1 / dtSeconds;
      this.smoothedFps = this.smoothedFps * 0.9 + instant * 0.1;
    }
    this.statsTimer += dtSeconds;
    if (this.statsTimer < 0.25) return;
    this.statsTimer = 0;

    const fps = Math.round(this.smoothedFps);
    const presetLabel = this.currentConfig.preset.toUpperCase();
    this.pillText.text = `QUALITY: ${presetLabel}  //  ${fps} FPS`;

    if (this.panelOpen) {
      const stats = this.scene.renderPipeline.stats.total;
      const trisK = (stats.triangles / 1000).toFixed(1);
      this.statsText.text = `${fps} FPS  ·  ${stats.draws} DRAWS  ·  ${trisK}K TRIS`;
    }
  }

  /**
   * Returns true if the given client coordinate lies over any visible omega-engine UI element,
   * so the 3D graph picker ignores clicks/hovers meant for the HUD.
   */
  containsClientPoint(clientX: number, clientY: number): boolean {
    const rect = this.htmlCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    return this.containsCanvasPoint(clientX - rect.left, clientY - rect.top);
  }

  /** Returns true if a CSS-pixel coordinate inside the canvas overlaps any visible UI panel/button. */
  containsCanvasPoint(x: number, y: number, pad = 0): boolean {
    for (const node of this.uiCanvas.nodes) {
      if (!node.entity.active || !node.entity.show) continue;
      if (!node.entity.getBehaviour(UiPanel) && !node.entity.getBehaviour(UiButton)) continue;
      const nx = node.matrix[4] - pad;
      const ny = node.matrix[5] - pad;
      if (x >= nx && x <= nx + node.width + pad * 2 && y >= ny && y <= ny + node.height + pad * 2) {
        return true;
      }
    }
    return false;
  }

  private add(
    kind: UiKind,
    name: string,
    parent: SceneEntity,
    edit?: (rect: UiRect, entity: SceneEntity) => void,
  ): SceneEntity {
    const made = UiFactory.element(kind, name);
    edit?.(made[0].getBehaviour(UiRect)!, made[0]);
    return UiFactory.addTo(this.scene, made, parent);
  }

  private buildBottomPill(): void {
    const pill = this.add('button', 'QualityPill', this.canvasEntity, (r, e) => {
      r.anchorTo('top-left', { x: 16, y: 112 });
      r.size = { x: 204, y: 32 };
      const panel = e.getBehaviour(UiPanel);
      if (panel) {
        panel.color = BG_DARK;
        panel.radius = 2;
        panel.border = 1;
        panel.borderColor = BORDER_CYAN;
      }
    });

    this.pillText = this.findChildText(pill)!;
    this.pillText.text = `QUALITY: ${this.currentConfig.preset.toUpperCase()}  //  60 FPS`;
    this.pillText.size = 11;
    this.pillText.weight = 600;
    this.pillText.color = TEXT_CYAN;

    pill.getBehaviour(UiButton)!.onClick.subscribe(() => {
      this.setPanelOpen(!this.panelOpen);
    });
  }

  private buildQualityPanel(): void {
    this.panelEntity = this.add('layout', 'QualityPanel', this.canvasEntity, (r, e) => {
      r.anchorTo('top-left', { x: 16, y: 152 });
      r.size = { x: 304, y: 0 };
      r.fitHeight = true;
      Object.assign(e.getBehaviour(UiLayout)!, {
        direction: 'column',
        gap: 9,
        align: 'stretch',
        padding: { left: 16, top: 14, right: 16, bottom: 14 },
      });
      const panel = new UiPanel();
      panel.color = BG_PANEL;
      panel.endColor = BG_PANEL_END;
      panel.gradient = 'vertical';
      panel.radius = 4;
      panel.border = 1;
      panel.borderColor = BORDER_CYAN;
      e.addBehaviour(panel);
      e.addBehaviour(Object.assign(new UiAppear(), { scale: 0.95, ease: 'back', duration: 0.16 }));
    });
    this.panelEntity.active = false;

    // Header row
    const header = this.addRow(this.panelEntity, 'Header', 22);
    this.addLabel(header, 'ENGINE QUALITY', 13, TEXT_CYAN, 600, 1);
    const closeBtn = this.addSmallButton(header, 'X', 24, 22, () => this.setPanelOpen(false));
    closeBtn.panel.borderColor = BORDER_SUBTLE;

    // Live telemetry line
    this.statsText = this.add('text', 'Stats', this.panelEntity, (r, e) => {
      r.size = { x: 0, y: 16 };
      const t = e.getBehaviour(UiText)!;
      t.text = '60 FPS  ·  0 DRAWS  ·  0.0K TRIS';
      t.size = 11;
      t.weight = 600;
      t.color = TEXT_MUTED;
    }).getBehaviour(UiText)!;

    // Quality Presets
    this.addSectionLabel(this.panelEntity, 'PRESET');
    const presetRow = this.addRow(this.panelEntity, 'PresetRow', 28);
    const presets: [EngineQualityPreset, string][] = [
      ['low', 'LOW'],
      ['medium', 'MED'],
      ['high', 'HIGH'],
      ['ultra', 'ULTRA'],
    ];
    for (const [key, label] of presets) {
      const btn = this.addChoiceButton(presetRow, label, () => {
        if (this.syncing) return;
        this.currentConfig = presetConfig(key);
        this.syncControls();
        this.onConfigChange({ ...this.currentConfig }, true);
      });
      this.presetButtons.set(key, btn);
    }

    // Anti-Aliasing
    this.addSectionLabel(this.panelEntity, 'ANTI-ALIASING');
    const aaRow = this.addRow(this.panelEntity, 'AaRow', 26);
    const aaModes: [EngineAntiAliasingMode, string][] = [
      ['none', 'OFF'],
      ['fxaa', 'FXAA'],
      ['msaa', 'MSAA 4X'],
    ];
    for (const [key, label] of aaModes) {
      const btn = this.addChoiceButton(aaRow, label, () => this.patchConfig({ antiAliasing: key }));
      this.aaButtons.set(key, btn);
    }

    // Tone Mapping
    this.addSectionLabel(this.panelEntity, 'TONE MAPPING');
    const tmRow = this.addRow(this.panelEntity, 'TmRow', 26);
    const tmModes: [EngineToneMappingMode, string][] = [
      ['none', 'NONE'],
      ['reinhard', 'REINHARD'],
      ['aces', 'ACES'],
    ];
    for (const [key, label] of tmModes) {
      const btn = this.addChoiceButton(tmRow, label, () => this.patchConfig({ toneMapping: key }));
      this.tmButtons.set(key, btn);
    }

    // Bloom toggle + intensity slider
    this.bloomToggle = this.addSwitchRow(this.panelEntity, 'Bloom Glow', (on) =>
      this.patchConfig({ bloomEnabled: on }),
    );
    const bloomValRow = this.addRow(this.panelEntity, 'BloomValRow', 16);
    this.addLabel(bloomValRow, 'Bloom Intensity', 11, TEXT_MUTED, 600, 1);
    this.bloomValueText = this.addLabel(bloomValRow, '0.38', 11, TEXT_CYAN, 600, 0, 44, 'right');
    this.bloomSlider = this.addSlider(this.panelEntity, 0, 1, 0.02, (v) =>
      this.patchConfig({ bloomIntensity: v }),
    );

    // Depth Fog & Starfield toggles
    this.fogToggle = this.addSwitchRow(this.panelEntity, 'Depth Fog', (on) =>
      this.patchConfig({ fogEnabled: on }),
    );
    this.starfieldToggle = this.addSwitchRow(this.panelEntity, 'Space Starfield', (on) =>
      this.patchConfig({ starfieldEnabled: on }),
    );

    // Render Scale slider + Dynamic Resolution toggle
    const scaleValRow = this.addRow(this.panelEntity, 'ScaleValRow', 16);
    this.addLabel(scaleValRow, 'Render Scale', 11, TEXT_MUTED, 600, 1);
    this.scaleValueText = this.addLabel(scaleValRow, '100%', 11, TEXT_CYAN, 600, 0, 44, 'right');
    this.scaleSlider = this.addSlider(this.panelEntity, 0.5, 1.5, 0.05, (v) =>
      this.patchConfig({ renderScale: v }),
    );
    this.dynResToggle = this.addSwitchRow(this.panelEntity, 'Dynamic Resolution', (on) =>
      this.patchConfig({ dynamicResolution: on }),
    );
  }

  private patchConfig(patch: Partial<EngineQualityConfig>): void {
    if (this.syncing) return;
    this.currentConfig = { ...this.currentConfig, ...patch };
    this.syncControls();
    this.onConfigChange({ ...this.currentConfig }, false);
  }

  private syncControls(): void {
    this.syncing = true;
    try {
      this.presetButtons.forEach((btn, key) => this.styleChoice(btn, key === this.currentConfig.preset));
      this.aaButtons.forEach((btn, key) => this.styleChoice(btn, key === this.currentConfig.antiAliasing));
      this.tmButtons.forEach((btn, key) => this.styleChoice(btn, key === this.currentConfig.toneMapping));

      this.bloomToggle.on = this.currentConfig.bloomEnabled;
      this.bloomSlider.value = this.currentConfig.bloomIntensity;
      this.bloomValueText.text = this.currentConfig.bloomIntensity.toFixed(2);

      this.fogToggle.on = this.currentConfig.fogEnabled;
      this.starfieldToggle.on = this.currentConfig.starfieldEnabled;

      this.scaleSlider.value = this.currentConfig.renderScale;
      this.scaleValueText.text = `${Math.round(this.currentConfig.renderScale * 100)}%`;
      this.dynResToggle.on = this.currentConfig.dynamicResolution;
    } finally {
      this.syncing = false;
    }
  }

  private styleChoice(btn: StyledButton, active: boolean): void {
    btn.panel.color = active ? BG_BTN_ACTIVE : BG_BTN;
    btn.panel.borderColor = active ? BORDER_CYAN : BORDER_SUBTLE;
    btn.text.color = active ? TEXT_LIGHT : TEXT_MUTED;
  }

  private addRow(parent: SceneEntity, name: string, height: number): SceneEntity {
    return this.add('layout', name, parent, (r, e) => {
      r.size = { x: 0, y: height };
      Object.assign(e.getBehaviour(UiLayout)!, {
        direction: 'row',
        gap: 6,
        align: 'center',
        padding: { left: 0, top: 0, right: 0, bottom: 0 },
      });
    });
  }

  private addSectionLabel(parent: SceneEntity, text: string): void {
    this.add('text', `Section_${text}`, parent, (r, e) => {
      r.size = { x: 0, y: 14 };
      const t = e.getBehaviour(UiText)!;
      t.text = text;
      t.size = 10;
      t.weight = 600;
      t.color = TEXT_MUTED;
    });
  }

  private addLabel(
    parent: SceneEntity,
    text: string,
    size: number,
    color: Color,
    weight = 600,
    grow = 0,
    width = 0,
    align: 'left' | 'center' | 'right' = 'left',
  ): UiText {
    return this.add('text', `Lbl_${text}`, parent, (r, e) => {
      r.size = { x: width, y: size + 4 };
      r.grow = grow;
      const t = e.getBehaviour(UiText)!;
      t.text = text;
      t.size = size;
      t.weight = weight;
      t.color = color;
      t.align = align;
    }).getBehaviour(UiText)!;
  }

  private addChoiceButton(parent: SceneEntity, label: string, onClick: () => void): StyledButton {
    const entity = this.add('button', `Choice_${label}`, parent, (r, e) => {
      r.size = { x: 0, y: 26 };
      r.grow = 1;
      const panel = e.getBehaviour(UiPanel)!;
      panel.color = BG_BTN;
      panel.radius = 4;
      panel.border = 1;
      panel.borderColor = BORDER_SUBTLE;
    });
    const text = this.findChildText(entity)!;
    text.text = label;
    text.size = 11;
    text.weight = 600;
    text.color = TEXT_MUTED;
    entity.getBehaviour(UiButton)!.onClick.subscribe(onClick);
    return { entity, panel: entity.getBehaviour(UiPanel)!, text };
  }

  private addSmallButton(
    parent: SceneEntity,
    label: string,
    width: number,
    height: number,
    onClick: () => void,
  ): StyledButton {
    const entity = this.add('button', `Btn_${label}`, parent, (r, e) => {
      r.size = { x: width, y: height };
      const panel = e.getBehaviour(UiPanel)!;
      panel.color = BG_BTN;
      panel.radius = 4;
      panel.border = 1;
      panel.borderColor = BORDER_SUBTLE;
    });
    const text = this.findChildText(entity)!;
    text.text = label;
    text.size = 12;
    text.weight = 600;
    text.color = TEXT_LIGHT;
    entity.getBehaviour(UiButton)!.onClick.subscribe(onClick);
    return { entity, panel: entity.getBehaviour(UiPanel)!, text };
  }

  private addSwitchRow(parent: SceneEntity, label: string, onChange: (on: boolean) => void): UiToggle {
    const row = this.addRow(parent, `Row_${label}`, 22);
    this.addLabel(row, label, 12, TEXT_LIGHT, 600, 1);
    const entity = this.add('toggle', `Toggle_${label}`, row, (r, e) => {
      r.size = { x: 38, y: 20 };
      const tog = e.getBehaviour(UiToggle)!;
      tog.look = 'switch';
      tog.offColor = TOGGLE_OFF;
      tog.onColor = TOGGLE_ON;
      tog.markColor = TEXT_LIGHT;
    });
    // Hide the default child label of UiFactory toggle since we placed our own on the left.
    const childText = this.findChildText(entity);
    if (childText) childText.text = '';
    const toggle = entity.getBehaviour(UiToggle)!;
    toggle.onChange.subscribe(onChange);
    return toggle;
  }

  private addSlider(
    parent: SceneEntity,
    min: number,
    max: number,
    step: number,
    onChange: (v: number) => void,
  ): UiSlider {
    const entity = this.add('slider', 'Slider', parent, (r, e) => {
      r.size = { x: 0, y: 18 };
      const s = e.getBehaviour(UiSlider)!;
      s.min = min;
      s.max = max;
      s.step = step;
      s.thickness = 4;
      s.trackColor = TOGGLE_OFF;
      s.fillColor = TOGGLE_ON;
      s.knobColor = TEXT_LIGHT;
    });
    const slider = entity.getBehaviour(UiSlider)!;
    slider.onChange.subscribe(onChange);
    return slider;
  }

  /**
   * Pre-rasterizes all ASCII characters used by the UI into the shared GlyphAtlas before the
   * panel opens, avoiding omega-engine's per-frame glyph budget splitting initial text across frames.
   */
  private warmupGlyphs(): void {
    const font = Font.get({ font: '', weight: 600, italic: false });
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.:/%-·× ';
    void font.whenReady().then(() => {
      for (const ch of chars) {
        Font.beginFrame();
        font.glyph(ch);
      }
    });
  }

  private findChildText(entity: SceneEntity): UiText | null {
    for (const childTransform of entity.transform.children) {
      const t = childTransform.parentEntity?.getBehaviour(UiText);
      if (t) return t;
    }
    return null;
  }
}
