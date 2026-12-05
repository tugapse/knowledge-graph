import {
  Component,
  OnInit,
  OnDestroy,
  ElementRef,
  ViewChild,
  HostListener,
  ChangeDetectionStrategy,
  ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { GraphStateService } from '../../services/graph-state.service';
import { GraphHierarchyService } from '../../services/graph-hierarchy.service';
import { GraphNode } from '../../core/graph.model';
import { docSectionsOf } from '../../core/doc-sections';

const MAX_RESULTS = 30;
const PLACEHOLDER_GROUP = 'External/Dependency';

interface TextPart { text: string; hit: boolean }

export interface SearchResult {
  node: GraphNode;
  score: number;
  nameParts: TextPart[];
  /** Which field matched when it isn't the name/path (shown as a hint). */
  matchedOn: 'symbol' | 'question' | 'summary' | 'docs' | 'type' | 'cluster' | null;
  /** The matching symbol / question, shown under the path. */
  detailParts?: TextPart[];
  /** Symbol to open in the inspector when this result is picked. */
  symbol?: string;
  color: string;
  cluster: string;
}

/** Splits `text` into highlighted / plain parts for every occurrence of `q`. */
export function highlight(text: string, q: string): TextPart[] {
  if (!q) return [{ text, hit: false }];
  const parts: TextPart[] = [];
  const lower = text.toLowerCase();
  let i = 0;
  while (i < text.length) {
    const at = lower.indexOf(q, i);
    if (at === -1) {
      parts.push({ text: text.slice(i), hit: false });
      break;
    }
    if (at > i) parts.push({ text: text.slice(i, at), hit: false });
    parts.push({ text: text.slice(at, at + q.length), hit: true });
    i = at + q.length;
  }
  return parts;
}

/** Like highlight(), but marks each word of `q` separately. */
export function highlightWords(text: string, q: string): TextPart[] {
  const words = q.split(/\s+/).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!words.length) return [{ text, hit: false }];
  const escaped = words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  return text.split(re).filter(Boolean).map(part => ({ text: part, hit: words.includes(part.toLowerCase()) }));
}

@Component({
  selector: 'app-graph-search',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './graph-search.html',
  styleUrl: './graph-search.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GraphSearchComponent implements OnInit, OnDestroy {
  @ViewChild('searchInput') searchInput!: ElementRef<HTMLInputElement>;
  @ViewChild('containerRef') containerRef!: ElementRef<HTMLDivElement>;
  @ViewChild('resultsRef') resultsRef?: ElementRef<HTMLDivElement>;

  query = '';
  isOpen = false;
  isFocused = false;
  results: SearchResult[] = [];
  totalMatches = 0;
  activeIndex = 0;

  private allNodes: GraphNode[] = [];
  private subscriptions = new Subscription();

  constructor(
    private state: GraphStateService,
    private hierarchy: GraphHierarchyService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.subscriptions.add(
      this.state.graphData$.subscribe(data => {
        this.allNodes = data?.nodes || [];
      })
    );
    // Close only when something is actually selected. (Search itself resets the focused
    // cluster to null, which previously closed the dropdown the moment it opened.)
    this.subscriptions.add(
      this.state.focusedNode$.subscribe(node => node && this.close())
    );
    this.subscriptions.add(
      this.state.focusedCluster$.subscribe(cluster => cluster && this.close())
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  @HostListener('window:keydown', ['$event'])
  handleGlobalKeys(e: KeyboardEvent): void {
    const input = this.searchInput?.nativeElement;
    const typingElsewhere = e.target instanceof HTMLInputElement && e.target !== input;
    if (((e.key === '/' && document.activeElement !== input) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) && !typingElsewhere) {
      e.preventDefault();
      input?.focus();
      input?.select();
      return;
    }
    if (e.key === 'Escape') {
      if (this.isOpen) {
        this.close();
        input?.blur();
      } else if (document.activeElement !== input) {
        this.state.clearSelection();
      }
      this.cdr.markForCheck();
    }
  }

  @HostListener('document:mousedown', ['$event'])
  onDocumentMouseDown(e: MouseEvent): void {
    if (this.containerRef && !this.containerRef.nativeElement.contains(e.target as Node)) {
      this.close();
    }
  }

  onInputKeydown(e: KeyboardEvent): void {
    if (!this.results.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.isOpen = true;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      this.activeIndex = (this.activeIndex + step + this.results.length) % this.results.length;
      this.scrollActiveIntoView();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const pick = this.results[this.activeIndex];
      if (pick) this.select(pick);
    }
  }

  onInput(e: Event): void {
    this.query = (e.target as HTMLInputElement).value;
    this.runSearch();
  }

  onFocus(): void {
    this.isFocused = true;
    if (this.results.length) this.isOpen = true;
  }

  onBlur(): void {
    this.isFocused = false;
  }

  clear(): void {
    this.query = '';
    if (this.searchInput) this.searchInput.nativeElement.value = '';
    this.runSearch();
    this.searchInput?.nativeElement.focus();
  }

  select(r: SearchResult): void {
    this.state.selectNode(r.node, r.symbol ?? null);
    this.close();
    this.searchInput?.nativeElement.blur();
  }

  setActive(i: number): void {
    this.activeIndex = i;
  }

  trackResult(_: number, r: SearchResult): string {
    return r.node.id + '#' + (r.symbol || '');
  }

  private close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.cdr.markForCheck();
  }

  private runSearch(): void {
    const q = this.query.trim().toLowerCase();
    if (!q) {
      this.results = [];
      this.totalMatches = 0;
      this.isOpen = false;
      this.state.setSearchResults([]);
      this.cdr.markForCheck();
      return;
    }

    const scored: SearchResult[] = [];
    for (const node of this.allNodes) {
      const r = this.score(node, q);
      if (r) scored.push(r);
    }
    scored.sort((a, b) => b.score - a.score || (a.node.name || a.node.id).localeCompare(b.node.name || b.node.id));

    this.totalMatches = scored.length;
    this.results = scored.slice(0, MAX_RESULTS);
    this.activeIndex = 0;
    this.isOpen = true;
    this.state.setSearchResults(scored.map(s => s.node));
    this.cdr.markForCheck();
    this.scrollActiveIntoView();
  }

  /**
   * File name > symbol name > path > "Look here to" question > type / cluster >
   * summary, symbol description and doc lead.
   */
  private score(node: GraphNode, q: string): SearchResult | null {
    const name = (node.name || node.id.split('/').pop() || node.id);
    const lname = name.toLowerCase();
    const id = node.id.toLowerCase();
    // Prose fields match when every word of the query appears ("terminal ui mode").
    const words = q.split(/\s+/).filter(Boolean);
    const has = (t: string | undefined) => {
      if (!t) return false;
      const lt = t.toLowerCase();
      return words.every(w => lt.includes(w));
    };
    const symbols = node.symbols || [];

    let score = 0;
    let matchedOn: SearchResult['matchedOn'] = null;
    let detail = '';
    let symbol: string | undefined;

    const symbolHit = (pick: (n: string) => boolean) => symbols.find(sym => pick(sym.name.toLowerCase()));
    const bareName = (n: string) => n.split('.').pop() || n;

    if (lname === q) score = 100;
    else if (lname.startsWith(q)) score = 80;
    else if (lname.includes(q)) score = 60;
    else {
      const exact = symbolHit(n => n === q || bareName(n) === q);
      const partial = exact || symbolHit(n => n.includes(q));
      if (partial) {
        score = exact ? 70 : 50;
        matchedOn = 'symbol';
        symbol = partial.name;
        detail = `${partial.label} ${partial.name}`;
      } else if (id.includes(q)) score = 45;
      else {
        const question = docSectionsOf(node).lookHere.find(has);
        const described = symbols.find(sym => has(sym.description));
        if (question) { score = 35; matchedOn = 'question'; detail = question; }
        else if (has(node.group)) { score = 25; matchedOn = 'type'; }
        else if (has(node.subsystem)) { score = 20; matchedOn = 'cluster'; }
        else if (has(node.semantic_summary)) { score = 12; matchedOn = 'summary'; }
        else if (has(docSectionsOf(node).lead)) { score = 11; matchedOn = 'docs'; }
        else if (described) {
          score = 10;
          matchedOn = 'symbol';
          symbol = described.name;
          detail = `${described.name}: ${described.description}`;
        }
        else return null;
      }
    }

    if (node.group === PLACEHOLDER_GROUP) score -= 15; // real documented nodes first
    if (node.raw_markdown) score += 2;

    const c = this.hierarchy.getNodeBaseColor(node);
    return {
      node,
      score,
      matchedOn,
      nameParts: highlight(name, q),
      detailParts: detail ? highlightWords(detail, q) : undefined,
      symbol,
      color: `rgb(${c.r}, ${c.g}, ${c.b})`,
      cluster: (node._levels || [node.subsystem || '']).join(' / ')
    };
  }

  private scrollActiveIntoView(): void {
    requestAnimationFrame(() => {
      const list = this.resultsRef?.nativeElement;
      const el = list?.querySelector<HTMLElement>(`[data-index="${this.activeIndex}"]`);
      if (!list || !el) return;
      if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop;
      else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
      }
    });
    this.cdr.markForCheck();
  }
}
