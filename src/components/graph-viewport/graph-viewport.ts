import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  Inject,
  Input,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { GraphLink, GraphNode } from '../../core/graph.model';
import {
  GRAPH_SCENE_HOST_FACTORY,
  GraphSceneHostFactory,
  IGraphSceneHost,
} from '../../engine/graph-scene-host.token';
import { GraphSelectionSnapshot } from '../../engine/graph-visual-state';
import { GraphHierarchyService } from '../../services/graph-hierarchy.service';
import { GraphStateService } from '../../services/graph-state.service';
import { GraphStyleConfig, GraphStyleService } from '../../services/graph-style.service';
import { GraphHudComponent } from '../graph-hud/graph-hud';
import { GraphStylePanelComponent } from '../graph-style-panel/graph-style-panel';

interface HoverTooltip {
  node: GraphNode;
  x: number;
  y: number;
}

@Component({
  selector: 'app-graph-viewport',
  standalone: true,
  imports: [CommonModule, GraphHudComponent, GraphStylePanelComponent],
  templateUrl: './graph-viewport.html',
  styleUrl: './graph-viewport.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GraphViewportComponent implements OnInit, OnDestroy {
  @ViewChild('graphCanvas', { static: true }) graphCanvas!: ElementRef<HTMLDivElement>;
  /** Forwarded to the HUD header; empty/undefined shows the default title. */
  @Input() title?: string | null;

  hovered: HoverTooltip | null = null;

  private host: IGraphSceneHost | null = null;
  private destroyed = false;
  private subscriptions = new Subscription();
  private physicsRebuildTimer: ReturnType<typeof setTimeout> | null = null;
  private selectionQueued = false;

  private selection: GraphSelectionSnapshot = {
    focusedNode: null,
    focusedCluster: null,
    focusedClusterShowsLinks: false,
    selectionIntensity: 0,
    highlightNodes: new Set<string>(),
    semiHighlightNodes: new Set<string>(),
    rootClusterNodes: new Set<string>(),
    highlightLinks: new Set<GraphLink>(),
    searchMatchingNodes: new Set<string>(),
  };

  constructor(
    private state: GraphStateService,
    private hierarchy: GraphHierarchyService,
    private styleService: GraphStyleService,
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef,
    @Inject(GRAPH_SCENE_HOST_FACTORY) private hostFactory: GraphSceneHostFactory,
  ) {}

  ngOnInit(): void {
    this.initSceneHost();
    this.bindStateStreams();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.physicsRebuildTimer) clearTimeout(this.physicsRebuildTimer);
    this.subscriptions.unsubscribe();
    if (this.host) {
      this.host.dispose();
      this.host = null;
    }
  }

  public resetCamera(): void {
    this.host?.resetCamera();
  }

  public getScreenCoords(x: number, y: number, z: number): { x: number; y: number } | null {
    return this.host ? this.host.getScreenCoords(x, y, z) : null;
  }

  private initSceneHost(): void {
    this.ngZone.runOutsideAngular(() => {
      void this.hostFactory(
        this.graphCanvas.nativeElement,
        this.hierarchy,
        this.styleService,
        {
          onNodeClick: (node) => {
            this.ngZone.run(() => this.state.selectNode(node));
          },
          onBackgroundClick: () => {
            this.ngZone.run(() => this.state.clearSelection());
          },
          onNodeHover: (node, clientX, clientY) => {
            this.updateHoverTooltip(node, clientX, clientY);
          },
        },
      ).then((host) => {
        if (this.destroyed) {
          host.dispose();
          return;
        }
        this.host = host;
        const data = this.state.graphData;
        if (data) {
          host.setGraphData(data, this.state.clusterGroups);
          host.setSelection(this.selection);
        }
      });
    });
  }

  private updateHoverTooltip(node: GraphNode | null, clientX: number, clientY: number): void {
    if (!node) {
      if (this.hovered !== null) {
        this.ngZone.run(() => {
          this.hovered = null;
          this.cdr.markForCheck();
        });
      }
      return;
    }

    const rect = this.graphCanvas.nativeElement.getBoundingClientRect();
    const x = clientX - rect.left + 14;
    const y = clientY - rect.top + 14;

    this.ngZone.run(() => {
      this.hovered = { node, x, y };
      this.cdr.markForCheck();
    });
  }

  private bindStateStreams(): void {
    let lastLayoutKey = this.layoutKey(this.styleService.style);

    this.subscriptions.add(
      this.styleService.style$.subscribe((style) => {
        if (!this.host) return;
        const nextLayoutKey = this.layoutKey(style);
        if (nextLayoutKey !== lastLayoutKey) {
          lastLayoutKey = nextLayoutKey;
          this.scheduleLayoutRebuild();
          this.host.applyStyle(style, false);
        } else {
          this.host.applyStyle(style, false);
        }
      }),
    );

    this.subscriptions.add(
      this.state.graphData$.subscribe((data) => {
        if (!data || !this.host) return;
        this.host.setGraphData(data, this.state.clusterGroups);
      }),
    );

    this.subscriptions.add(
      this.state.focusedNode$.subscribe((node) => {
        this.selection = { ...this.selection, focusedNode: node };
        this.queueSelectionUpdate();
      }),
    );

    this.subscriptions.add(
      this.state.focusedCluster$.subscribe((cluster) => {
        let showsLinks = false;
        if (cluster) {
          const prefix = cluster + ' / ';
          let directSubClusters = 0;
          for (const key of Object.keys(this.state.clusterGroups)) {
            if (key.startsWith(prefix) && !key.slice(prefix.length).includes(' / ')) {
              directSubClusters++;
              if (directSubClusters > 2) break;
            }
          }
          showsLinks = directSubClusters <= 2;
        }
        this.selection = {
          ...this.selection,
          focusedCluster: cluster,
          focusedClusterShowsLinks: showsLinks,
        };
        this.queueSelectionUpdate();
      }),
    );

    this.subscriptions.add(
      this.state.selectionIntensity$.subscribe((val) => {
        this.selection = { ...this.selection, selectionIntensity: val };
        this.queueSelectionUpdate();
      }),
    );

    this.subscriptions.add(
      this.state.highlightNodes$.subscribe((nodes) => {
        this.selection = { ...this.selection, highlightNodes: nodes };
        this.queueSelectionUpdate();
      }),
    );

    this.subscriptions.add(
      this.state.semiHighlightNodes$.subscribe((nodes) => {
        this.selection = { ...this.selection, semiHighlightNodes: nodes };
        this.queueSelectionUpdate();
      }),
    );

    this.subscriptions.add(
      this.state.rootClusterNodes$.subscribe((nodes) => {
        this.selection = { ...this.selection, rootClusterNodes: nodes };
        this.queueSelectionUpdate();
      }),
    );

    this.subscriptions.add(
      this.state.highlightLinks$.subscribe((links) => {
        this.selection = { ...this.selection, highlightLinks: links };
        this.queueSelectionUpdate();
      }),
    );

    this.subscriptions.add(
      this.state.searchMatchingNodes$.subscribe((nodes) => {
        this.selection = { ...this.selection, searchMatchingNodes: nodes };
        this.queueSelectionUpdate();
      }),
    );

    this.subscriptions.add(
      this.state.cameraTarget$.subscribe((target) => {
        if (!target || !this.host) return;
        this.host.flyTo(target.pos, target.lookAt, target.duration, !!target.avoidPanel);
      }),
    );
  }

  private queueSelectionUpdate(): void {
    if (!this.host || this.selectionQueued) return;
    this.selectionQueued = true;
    queueMicrotask(() => {
      this.selectionQueued = false;
      this.host?.setSelection(this.selection);
    });
  }

  private layoutKey(style: GraphStyleConfig): string {
    return JSON.stringify([style.physics, style.dag]);
  }

  private scheduleLayoutRebuild(): void {
    if (this.physicsRebuildTimer) clearTimeout(this.physicsRebuildTimer);
    this.physicsRebuildTimer = setTimeout(() => {
      this.physicsRebuildTimer = null;
      const data = this.state.graphData;
      if (!data || !this.host) return;
      const groups = this.hierarchy.buildClusterGroups(data.nodes, data.links);
      this.state.setClusterGroups(groups);
      this.host.applyStyle(this.styleService.style, true, groups);
    }, 80);
  }
}
