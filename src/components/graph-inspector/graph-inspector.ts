import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, HostListener, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { GraphStateService, NeighborRelation } from '../../services/graph-state.service';
import { GraphHierarchyService } from '../../services/graph-hierarchy.service';
import { DEFAULT_GRAPH_CONFIG } from '../../core/graph.config';
import { GraphNode, ClusterGroup, SymbolInfo } from '../../core/graph.model';
import { DocSections, docSectionsOf, slugify } from '../../core/doc-sections';
import { GraphStyleService, LinkTypeKey } from '../../services/graph-style.service';
import { createNodeResolver, refSegments } from '../../core/graph-normalize';

import * as marked from 'marked';

const PANEL_WIDTH_KEY = 'kg.inspector.width';
const COLLAPSED_SECTIONS_KEY = 'kg.inspector.collapsed';
const HIDDEN_RELATIONS_KEY = 'kg.inspector.hiddenRelations';
const SHOW_EXTERNAL_KEY = 'kg.inspector.showExternal';
const HIDDEN_KINDS_KEY = 'kg.inspector.hiddenKinds';
const ZOOM_KEY = 'kg.inspector.zoom';
const ZOOM_STEP = 0.1;
/** Strongest coupling first; unknown relation types sort after these. */
const RELATION_ORDER = ['extends', 'inherits', 'calls', 'imports', 'depends_on', 'see', 'uses'];
/** Symbol kinds in display order; unknown kinds go last. */
const KIND_ORDER = ['Class', 'Enum', 'Type', 'Constructor', 'Method', 'Property', 'Function', 'staticmethod', 'classmethod', 'Constant', 'Variable'];
const KIND_COLORS: Record<string, string> = {
  Class: '#c084fc', Enum: '#c084fc', Type: '#38bdf8', Constructor: '#fbbf24', Method: '#00ffaa',
  staticmethod: '#00ffaa', classmethod: '#00ffaa', Property: '#5eead4', Function: '#00f0ff',
  Constant: '#f472b6', Variable: '#f9a8d4'
};

export interface SymbolGroup {
  symbol: SymbolInfo;
  children: SymbolInfo[];
}
const DEFAULT_PANEL_WIDTH = 640;
const MIN_PANEL_WIDTH = 420;
const MAX_PANEL_WIDTH = 1100;

@Component({
  selector: 'app-graph-inspector',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './graph-inspector.html',
  styleUrl: './graph-inspector.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GraphInspectorComponent implements OnInit, OnDestroy {
  activeTab: 'overview' | 'symbols' | 'docs' = 'overview';
  panelTitle = 'COMPONENT INSPECTOR';
  isCollapsed = false;
  canGoBack = false;
  panelWidth = this.initialWidth();

  focusedNode: GraphNode | null = null;
  focusedCluster: string | null = null;
  clusterGroups: Record<string, ClusterGroup> = {};
  activeClusterGroup: ClusterGroup | null = null;
  childClusters: string[] = [];

  breadcrumbs: { name: string; path: string }[] = [];
  historyStack: string[] = [];
  semiHighlightCount = 0;
  parentClusterName = '';
  activeNeighbors: NeighborRelation[] = [];
  /** Rendered markdown docs, with links annotated to point at graph nodes/clusters. */
  docsHtml: SafeHtml | string = '';
  /** The focused node's doc, split into the JARVIS sections. */
  doc: DocSections | null = null;

  /** Symbols tab state. */
  symbols: SymbolInfo[] = [];
  symbolTree: SymbolGroup[] = [];
  symbolKinds: { label: string; count: number }[] = [];
  symbolQuery = '';
  hiddenKinds = new Set<string>(this.readStoredList(HIDDEN_KINDS_KEY));
  openSymbols = new Set<string>();
  flashSymbol: string | null = null;
  driftCount = 0;
  clusterTotals = { symbols: 0, sideEffects: 0, documented: 0 };

  private inlineCache = new Map<string, SafeHtml>();

  /** Inspector-only text zoom, on top of the global text size. */
  readonly minZoom = 0.7;
  readonly maxZoom = 2;
  zoom = this.readZoom();

  private resolverNodes: GraphNode[] | null = null;
  private nodeResolver: ReturnType<typeof createNodeResolver> | null = null;

  collapsedSections = new Set<string>(this.readCollapsedSections());

  /** Filtered + ordered relation lists shown in SPECS. */
  outgoing: NeighborRelation[] = [];
  incoming: NeighborRelation[] = [];
  outgoingTotal = 0;
  incomingTotal = 0;

  /** Relation types present on the selected node, for the filter chips. */
  relationTypes: { relation: string; count: number }[] = [];
  externalCount = 0;
  hiddenRelations = new Set<string>(this.readStoredList(HIDDEN_RELATIONS_KEY));
  showExternal = this.readStoredFlag(SHOW_EXTERNAL_KEY, true);

  private readonly legendDefs: { label: string; key: LinkTypeKey }[] = [
    { label: 'IMPORTS', key: 'imports' },
    { label: 'CALLS / EXTENDS', key: 'calls' },
    { label: 'INHERITS / DEPENDS_ON', key: 'inherits' },
    { label: 'SEE (FROM DOCS)', key: 'uses' },
    { label: 'DEFAULT / OTHER', key: 'default' }
  ];

  get legendItems() {
    return this.legendDefs.map(d => ({ label: d.label, color: this.styleService.linkColor(d.key) }));
  }

  private subscriptions = new Subscription();

  constructor(
    private state: GraphStateService,
    private hierarchy: GraphHierarchyService,
    private cdr: ChangeDetectorRef,
    private sanitizer: DomSanitizer,
    private styleService: GraphStyleService,
    private host: ElementRef<HTMLElement>
  ) {}

  ngOnInit(): void {
    console.log('GraphInspectorComponent initialized');
    this.subscriptions.add(
      this.state.clusterGroups$.subscribe(groups => {
        this.clusterGroups = groups;
        this.updateClusterView();
        this.cdr.markForCheck();
      })
    );

    this.subscriptions.add(
      this.state.focusedNode$.subscribe(node => {
        this.focusedNode = node;
        if (node) this.isCollapsed = false; // a new selection always reveals the panel
        this.updateNodeView();
        this.cdr.markForCheck();
      })
    );

    this.subscriptions.add(
      this.state.focusedCluster$.subscribe(cluster => {
        this.focusedCluster = cluster;
        if (cluster) {
          this.isCollapsed = false;
          this.activeTab = 'overview'; // clusters have no symbols or docs
        }
        this.updateClusterView();
        this.cdr.markForCheck();
      })
    );

    this.subscriptions.add(
      this.state.semiHighlightNodes$.subscribe(set => {
        this.semiHighlightCount = set.size;
        this.cdr.markForCheck();
      })
    );

    this.subscriptions.add(
      this.state.activeNeighbors$.subscribe(neighbors => {
        this.activeNeighbors = neighbors;
        this.relationTypes = this.countRelationTypes(neighbors);
        this.applyRelationFilters();
        this.cdr.markForCheck();
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  onFocusCluster(clusterName: string): void {
    this.state.selectCluster(
      clusterName,
      DEFAULT_GRAPH_CONFIG.camera.badgeYOffset,
      DEFAULT_GRAPH_CONFIG.camera.baseDistance,
      DEFAULT_GRAPH_CONFIG.camera.distanceScale
    );
  }

  onFocusNode(nodeId: string, symbol: string | null = null): void {
    const nodes = this.state.graphData?.nodes || [];
    const node =
      nodes.find(n => n.id === nodeId) ||
      this.getResolver()?.('', nodeId) ||
      null;
    if (!node) return;

    if (this.focusedNode && this.focusedNode.id !== node.id) {
      this.historyStack.push(this.focusedNode.id);
    }
    this.state.selectNode(node, symbol);
    this.canGoBack = this.historyStack.length > 0;
  }

  /** Doc links were annotated in renderDocs(); route them to a node or cluster. */
  @HostListener('click', ['$event'])
  onMarkdownClick(event: MouseEvent): void {
    const anchor = (event.target as HTMLElement).closest('.md-links a') as HTMLAnchorElement | null;
    if (!anchor) return;

    const { kgNode, kgCluster, kgKind } = anchor.dataset;
    if (kgKind === 'external' || kgKind === 'anchor') return; // let the browser handle it

    event.preventDefault();
    event.stopPropagation();
    if (kgNode) this.onFocusNode(kgNode);
    else if (kgCluster) {
      if (this.focusedNode) this.historyStack.push(this.focusedNode.id);
      this.canGoBack = this.historyStack.length > 0;
      this.onFocusCluster(kgCluster);
    }
  }

  zoomBy(steps: number): void {
    const next = Math.round((this.zoom + steps * ZOOM_STEP) * 10) / 10;
    this.setZoom(Math.min(this.maxZoom, Math.max(this.minZoom, next)));
  }

  resetZoom(): void {
    this.setZoom(1);
  }

  /** Ctrl/Cmd + / − / 0 while focus is inside the inspector resize its text, not the page. */
  @HostListener('keydown', ['$event'])
  onZoomKey(event: KeyboardEvent): void {
    if (!(event.ctrlKey || event.metaKey)) return;
    if (event.key === '+' || event.key === '=') this.zoomBy(1);
    else if (event.key === '-') this.zoomBy(-1);
    else if (event.key === '0') this.resetZoom();
    else return;
    event.preventDefault();
  }

  private setZoom(z: number): void {
    this.zoom = z;
    this.store(ZOOM_KEY, z);
    this.cdr.markForCheck();
  }

  private readZoom(): number {
    try {
      const z = Number(localStorage.getItem(ZOOM_KEY));
      return z >= 0.7 && z <= 2 ? z : 1;
    } catch {
      return 1;
    }
  }

  toggleCollapse(): void {
    this.isCollapsed = !this.isCollapsed;
  }

  onResizeStart(event: MouseEvent): void {
    event.preventDefault();
    const onMouseMove = (moveEvent: MouseEvent) => {
      // Calculate width based on mouse position relative to the right edge (24px margin)
      this.panelWidth = this.clampWidth(window.innerWidth - moveEvent.clientX - 24);
      this.cdr.markForCheck();
    };
    const onMouseUp = () => {
      try {
        localStorage.setItem(PANEL_WIDTH_KEY, String(this.panelWidth));
      } catch {
        /* storage unavailable */
      }
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }

  onBack(): void {
    const prevId = this.historyStack.pop();
    if (prevId) {
      const node = this.state.graphData?.nodes.find(n => n.id === prevId);
      if (node) {
        this.state.selectNode(node);
      }
    }
    this.canGoBack = this.historyStack.length > 0;
  }

  getLinkRgb(relation: string): string {
    const c = this.hierarchy.getLinkBaseColor({ source: '', target: '', relation });
    return `rgb(${c.r}, ${c.g}, ${c.b})`;
  }

  isRelationShown(relation: string): boolean {
    return !this.hiddenRelations.has(relation);
  }

  toggleRelation(relation: string): void {
    this.hiddenRelations.has(relation) ? this.hiddenRelations.delete(relation) : this.hiddenRelations.add(relation);
    this.store(HIDDEN_RELATIONS_KEY, [...this.hiddenRelations]);
    this.applyRelationFilters();
  }

  toggleExternal(): void {
    this.showExternal = !this.showExternal;
    this.store(SHOW_EXTERNAL_KEY, this.showExternal);
    this.applyRelationFilters();
  }

  showAllRelations(): void {
    this.hiddenRelations.clear();
    this.showExternal = true;
    this.store(HIDDEN_RELATIONS_KEY, []);
    this.store(SHOW_EXTERNAL_KEY, true);
    this.applyRelationFilters();
  }

  get hasActiveRelationFilter(): boolean {
    return !this.showExternal || this.relationTypes.some(t => this.hiddenRelations.has(t.relation));
  }

  /**
   * Order: project nodes before external packages, then by relation type
   * (strongest coupling first), then alphabetically.
   */
  private applyRelationFilters(): void {
    const rank = (r: string) => {
      const i = RELATION_ORDER.indexOf(r);
      return i === -1 ? RELATION_ORDER.length : i;
    };
    const order = (a: NeighborRelation, b: NeighborRelation) =>
      Number(this.isExternal(a)) - Number(this.isExternal(b)) ||
      rank(a.relation) - rank(b.relation) ||
      a.relation.localeCompare(b.relation) ||
      a.name.localeCompare(b.name);
    const visible = (n: NeighborRelation) =>
      !this.hiddenRelations.has(n.relation) && (this.showExternal || !this.isExternal(n));

    const out = this.activeNeighbors.filter(n => n.dir === 'OUT');
    const inc = this.activeNeighbors.filter(n => n.dir === 'IN');
    this.outgoingTotal = out.length;
    this.incomingTotal = inc.length;
    this.outgoing = out.filter(visible).sort(order);
    this.incoming = inc.filter(visible).sort(order);
  }

  private countRelationTypes(neighbors: NeighborRelation[]): { relation: string; count: number }[] {
    const counts = new Map<string, number>();
    neighbors.forEach(n => counts.set(n.relation, (counts.get(n.relation) || 0) + 1));
    this.externalCount = neighbors.filter(n => this.isExternal(n)).length;
    const rank = (r: string) => (RELATION_ORDER.indexOf(r) + RELATION_ORDER.length + 1) % (RELATION_ORDER.length + 1);
    return [...counts.entries()]
      .map(([relation, count]) => ({ relation, count }))
      .sort((a, b) => rank(a.relation) - rank(b.relation) || a.relation.localeCompare(b.relation));
  }

  private readStoredList(key: string): string[] {
    try {
      const v = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  private readStoredFlag(key: string, fallback: boolean): boolean {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v === 'true';
    } catch {
      return fallback;
    }
  }

  private store(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage unavailable */
    }
  }

  isSectionCollapsed(key: string): boolean {
    return this.collapsedSections.has(key);
  }

  /** Collapse state is kept per section (not per node) and remembered in this browser. */
  toggleSection(key: string): void {
    this.collapsedSections.has(key) ? this.collapsedSections.delete(key) : this.collapsedSections.add(key);
    try {
      localStorage.setItem(COLLAPSED_SECTIONS_KEY, JSON.stringify([...this.collapsedSections]));
    } catch {
      /* storage unavailable */
    }
  }

  isExternal(n: NeighborRelation): boolean {
    return n.id.startsWith('@external/') || n.group === 'External/Dependency';
  }

  getShortKey(path: string): string {
    return path.split(' / ').pop() || path;
  }

  private updateNodeView(): void {
    if (!this.focusedNode) {
      if (!this.focusedCluster) {
        this.panelTitle = 'COMPONENT INSPECTOR';
      }
      this.breadcrumbs = [];
      this.docsHtml = '';
      this.doc = null;
      this.symbols = [];
      this.symbolTree = [];
      return;
    }

    this.panelTitle = this.focusedNode.name || 'COMPONENT';
    const levels = this.focusedNode._levels || [this.focusedNode.subsystem || 'CORE'];
    this.breadcrumbs = levels.map((lvlName, idx) => ({
      name: lvlName,
      path: levels.slice(0, idx + 1).join(' / ')
    }));
    this.parentClusterName = levels.length > 1 ? levels.slice(0, -1).join(' / ') : levels[0];

    this.doc = this.focusedNode.raw_markdown ? docSectionsOf(this.focusedNode) : null;
    this.symbols = this.focusedNode.symbols || [];
    this.driftCount = this.symbols.filter(s => s.docstring_drift).length;
    this.symbolKinds = this.countKinds(this.symbols);
    this.openSymbols.clear();
    this.symbolQuery = '';
    this.inlineCache.clear();

    const target = this.state.focusedSymbol;
    if (target && this.symbols.some(s => s.name === target)) {
      this.revealSymbol(target);
    } else {
      this.rebuildSymbolTree();
      if (this.activeTab === 'symbols' && !this.symbols.length) this.activeTab = 'overview';
      if (this.activeTab === 'docs' && !this.focusedNode.raw_markdown) this.activeTab = 'overview';
    }

    this.renderDocs(this.focusedNode);
  }

  // ---------- Symbols ----------

  kindColor(label: string): string {
    return KIND_COLORS[label] || '#94a3b8';
  }

  kindShort(label: string): string {
    const map: Record<string, string> = {
      Constructor: 'INIT', staticmethod: 'STATIC', classmethod: 'CLS', Property: 'PROP', Constant: 'CONST', Variable: 'VAR', Function: 'FUNC', Method: 'METHOD'
    };
    return map[label] || label.toUpperCase();
  }

  /** Name inside its owner: `AgentIO.emit` -> `emit`. */
  shortName(sym: SymbolInfo): string {
    return sym.parent && sym.name.startsWith(sym.parent + '.') ? sym.name.slice(sym.parent.length + 1) : sym.name;
  }

  /** For classes, `parent` is the base class rather than an owner. */
  baseClass(sym: SymbolInfo): string | null {
    return sym.parent && !this.isOwnedBy(sym) ? sym.parent : null;
  }

  paramsOf(sym: SymbolInfo): { name: string; desc: string }[] {
    return Object.entries(sym.params || {}).map(([name, desc]) => ({ name, desc: String(desc) }));
  }

  symbolDomId(name: string): string {
    return 'sym-' + slugify(name);
  }

  isSymbolOpen(name: string): boolean {
    return this.openSymbols.has(name);
  }

  toggleSymbol(name: string): void {
    this.openSymbols.has(name) ? this.openSymbols.delete(name) : this.openSymbols.add(name);
  }

  expandAllSymbols(): void {
    this.symbolTree.forEach(g => [g.symbol, ...g.children].forEach(s => this.openSymbols.add(s.name)));
  }

  collapseAllSymbols(): void {
    this.openSymbols.clear();
  }

  onSymbolQuery(event: Event): void {
    this.symbolQuery = (event.target as HTMLInputElement).value;
    this.rebuildSymbolTree();
  }

  toggleKind(label: string): void {
    this.hiddenKinds.has(label) ? this.hiddenKinds.delete(label) : this.hiddenKinds.add(label);
    this.store(HIDDEN_KINDS_KEY, [...this.hiddenKinds]);
    this.rebuildSymbolTree();
  }

  showDriftSymbols(): void {
    const drift = this.symbols.filter(s => s.docstring_drift);
    if (drift.length) this.revealSymbol(drift[0].name);
    drift.forEach(s => this.openSymbols.add(s.name));
  }

  trackGroup(_: number, g: SymbolGroup): string {
    return g.symbol.name;
  }

  /** Opens the file a call resolves to, on the called symbol when it can be found there. */
  openCall(sym: SymbolInfo, call: string): void {
    const targetId = sym.call_targets?.[call];
    if (!targetId) return;
    const target = this.state.graphData?.nodes.find(n => n.id === targetId);
    const bare = call.split('(')[0];
    const symbols = target?.symbols || [];
    const hit =
      symbols.find(s => s.name === bare) ||
      symbols.find(s => bare.endsWith('.' + s.name)) ||
      symbols.find(s => !s.parent && s.name === bare.split('.').pop());
    this.onFocusNode(targetId, hit?.name ?? null);
  }

  /** A call to a symbol of this same file (`self._x`, `helper`), as that symbol's name. */
  localCall(call: string): string | null {
    const bare = call.split('(')[0].replace(/^(self|cls)\./, '');
    const hit =
      this.symbols.find(s => s.name === bare) ||
      this.symbols.find(s => s.name.endsWith('.' + bare));
    return hit ? hit.name : null;
  }

  revealLocal(name: string): void {
    this.revealSymbol(name);
  }

  private isOwnedBy(sym: SymbolInfo): boolean {
    return !!sym.parent && sym.name.startsWith(sym.parent + '.');
  }

  private countKinds(symbols: SymbolInfo[]): { label: string; count: number }[] {
    const counts = new Map<string, number>();
    symbols.forEach(s => counts.set(s.label, (counts.get(s.label) || 0) + 1));
    const rank = (k: string) => (KIND_ORDER.indexOf(k) + KIND_ORDER.length + 1) % (KIND_ORDER.length + 1);
    return [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => rank(a.label) - rank(b.label));
  }

  /** Groups members under their owning symbol, keeping file order; filters by kind and text. */
  private rebuildSymbolTree(): void {
    const q = this.symbolQuery.trim().toLowerCase();
    const matches = (s: SymbolInfo) =>
      !this.hiddenKinds.has(s.label) &&
      (!q || s.name.toLowerCase().includes(q) || (s.description || '').toLowerCase().includes(q) || (s.signature || '').toLowerCase().includes(q));

    const byName = new Map(this.symbols.map(s => [s.name, s]));
    const groups = new Map<string, SymbolGroup>();
    const order: SymbolGroup[] = [];
    const groupFor = (s: SymbolInfo): SymbolGroup => {
      let g = groups.get(s.name);
      if (!g) {
        g = { symbol: s, children: [] };
        groups.set(s.name, g);
        order.push(g);
      }
      return g;
    };

    this.symbols.forEach(s => {
      const owner = this.isOwnedBy(s) ? byName.get(s.parent!) : undefined;
      if (owner) groupFor(owner).children.push(s);
      else groupFor(s);
    });

    this.symbolTree = order
      .map(g => ({ symbol: g.symbol, children: g.children.filter(matches) }))
      .filter(g => matches(g.symbol) || g.children.length);
  }

  /** Switches to SYMBOLS, makes sure `name` is visible and open, scrolls to it and flashes it. */
  private revealSymbol(name: string): void {
    const sym = this.symbols.find(s => s.name === name);
    if (!sym) return;
    this.activeTab = 'symbols';
    this.symbolQuery = '';
    if (this.hiddenKinds.has(sym.label)) this.hiddenKinds.delete(sym.label);
    this.rebuildSymbolTree();
    this.openSymbols.add(name);
    this.flashSymbol = name;
    this.cdr.markForCheck();
    setTimeout(() => {
      this.host.nativeElement.querySelector('#' + CSS.escape(this.symbolDomId(name)))?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 50);
    setTimeout(() => {
      if (this.flashSymbol === name) {
        this.flashSymbol = null;
        this.cdr.markForCheck();
      }
    }, 1600);
  }

  // ---------- Markdown helpers ----------

  /** One line / paragraph of doc markdown, with links routed into the graph. */
  inline(md: string): SafeHtml {
    return this.cachedMarkdown('i:' + md, () => marked.parseInline(md, { async: false }) as string);
  }

  /** A multi-paragraph markdown block. */
  block(md: string): SafeHtml {
    return this.cachedMarkdown('b:' + md, () => marked.parse(md, { async: false }) as string);
  }

  scrollToDoc(slug: string): void {
    this.host.nativeElement.querySelector('#' + CSS.escape(slug))?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  private cachedMarkdown(key: string, render: () => string): SafeHtml {
    let html = this.inlineCache.get(key);
    if (!html) {
      html = this.sanitizer.bypassSecurityTrustHtml(this.annotateDocLinks(render()));
      this.inlineCache.set(key, html);
    }
    return html;
  }

  private renderDocs(node: GraphNode): void {
    if (!node.raw_markdown) {
      this.docsHtml = '';
      return;
    }
    const withoutTitle = node.raw_markdown.replace(/^\s*#\s+[^\n]*\n/, '');
    Promise.resolve(marked.parse(withoutTitle))
      .then((html: string) => {
        if (this.focusedNode !== node) return; // selection changed while parsing
        this.docsHtml = this.sanitizer.bypassSecurityTrustHtml(this.annotateDocLinks(html));
        this.cdr.markForCheck();
      })
      .catch(() => (this.docsHtml = ''));
  }

  /**
   * Strips active content from the rendered markdown and tags every link with what it
   * points at in the graph: a node, a cluster (when the file itself isn't a node), an
   * external URL, or nothing (rendered as a muted "missing" link).
   */
  private annotateDocLinks(html: string): string {
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstElementChild as HTMLElement;

    root.querySelectorAll('script, iframe, object, embed, style').forEach(el => el.remove());
    root.querySelectorAll('*').forEach(el =>
      [...el.attributes].forEach(a => {
        if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name);
      })
    );

    root.querySelectorAll('h2').forEach(h => (h.id = slugify(h.textContent || '')));

    root.querySelectorAll('a[href]').forEach(el => {
      const a = el as HTMLAnchorElement;
      const href = a.getAttribute('href') || '';
      const label = a.textContent || '';

      if (/^(https?:|mailto:)/i.test(href)) {
        a.dataset['kgKind'] = 'external';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.classList.add('kg-link-external');
        return;
      }
      if (href.startsWith('#')) {
        a.dataset['kgKind'] = 'anchor';
        return;
      }

      let node = this.getResolver()?.(label, href) ?? null;
      // A link back to the node being viewed, under a different name, is a bad href in the docs.
      if (node && node === this.focusedNode && label.trim().toLowerCase() !== (node.name || '').toLowerCase()) {
        node = null;
      }
      if (node) {
        a.dataset['kgKind'] = 'node';
        a.dataset['kgNode'] = node.id;
        a.title = `Open ${node.name || node.id}`;
        a.classList.add('kg-link-node');
        return;
      }

      const cluster = this.resolveCluster(href);
      if (cluster) {
        a.dataset['kgKind'] = 'cluster';
        a.dataset['kgCluster'] = cluster;
        a.title = `Not a node in the graph — focus cluster ${cluster}`;
        a.classList.add('kg-link-cluster');
        return;
      }

      a.dataset['kgKind'] = 'missing';
      a.title = 'Not in the graph';
      a.classList.add('kg-link-missing');
    });

    return root.innerHTML;
  }

  private getResolver(): ReturnType<typeof createNodeResolver> | null {
    const nodes = this.state.graphData?.nodes;
    if (!nodes) return null;
    if (nodes !== this.resolverNodes) {
      this.resolverNodes = nodes;
      this.nodeResolver = createNodeResolver(nodes);
    }
    return this.nodeResolver;
  }

  /** Deepest cluster whose path segments all appear (in order) in the link path. */
  private resolveCluster(href: string): string | null {
    const segs = refSegments(href).map(s => s.toLowerCase());
    if (!segs.length) return null;

    let best: { key: string; level: number } | null = null;
    for (const [key, grp] of Object.entries(this.clusterGroups)) {
      const parts = key.split(' / ').map(p => p.toLowerCase());
      let i = 0;
      for (const seg of segs) if (seg === parts[i]) i++;
      if (i === parts.length && (!best || parts.length > best.level)) {
        best = { key, level: parts.length };
      }
    }
    return best?.key ?? null;
  }

  private readCollapsedSections(): string[] {
    try {
      const saved = JSON.parse(localStorage.getItem(COLLAPSED_SECTIONS_KEY) || '[]');
      return Array.isArray(saved) ? saved.filter(k => typeof k === 'string') : [];
    } catch {
      return [];
    }
  }

  private initialWidth(): number {
    try {
      const saved = Number(localStorage.getItem(PANEL_WIDTH_KEY));
      if (saved) return this.clampWidth(saved);
    } catch {
      /* storage unavailable */
    }
    return this.clampWidth(DEFAULT_PANEL_WIDTH);
  }

  private clampWidth(w: number): number {
    const max = Math.max(MIN_PANEL_WIDTH, Math.min(MAX_PANEL_WIDTH, window.innerWidth - 120));
    return Math.max(MIN_PANEL_WIDTH, Math.min(max, w));
  }

  private updateClusterView(): void {
    if (!this.focusedCluster || this.focusedNode) {
      this.activeClusterGroup = null;
      this.childClusters = [];
      return;
    }

    const grp = this.clusterGroups[this.focusedCluster];
    if (!grp) return;

    this.activeClusterGroup = grp;
    this.clusterTotals = {
      symbols: grp.reduce((n, node) => n + (node.symbol_count || 0), 0),
      sideEffects: grp.filter(node => node.has_side_effects).length,
      documented: grp.filter(node => !!node.raw_markdown).length
    };
    const lvl = grp.level || 1;
    this.panelTitle = `CLUSTER / LEVEL ${lvl}`;

    const nextLevel = lvl + 1;
    this.childClusters = Object.keys(this.clusterGroups).filter(
      k => k.startsWith(this.focusedCluster + ' / ') && this.clusterGroups[k].level === nextLevel
    );
  }
}