import { GraphNode } from './graph.model';

export interface DocLink {
  label: string;
  href: string;
}

export interface DocListItem {
  /** Item text as markdown (links kept). */
  text: string;
  links: DocLink[];
}

export interface DocSection {
  heading: string;
  /** Anchor id used by the DOCS tab section nav. */
  slug: string;
  body: string;
}

/**
 * The fixed layout JARVIS writes for each file:
 *   # Title (`path`)
 *   lead paragraph
 *   ## Look here to / ## Not here / ## How it works / ## Changing it /
 *   ## Contracts & pitfalls / ## Configuration
 */
export interface DocSections {
  title: string;
  sourcePath: string;
  lead: string;
  lookHere: string[];
  notHere: DocListItem[];
  howItWorks: string;
  changingIt: string;
  pitfalls: string[];
  configuration: string;
  /** Every `##` section in order, known ones included. */
  sections: DocSection[];
}

const LINK_RE = /\[([^\]]+)\]\(([^)\s]+)\)/g;

export const slugify = (s: string): string =>
  'doc-' +
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const listItems = (body: string): string[] =>
  body
    .split('\n')
    .filter(l => /^\s*[-*]\s+/.test(l))
    .map(l => l.replace(/^\s*[-*]\s+/, '').trim())
    .filter(Boolean);

export const docLinks = (md: string): DocLink[] =>
  [...md.matchAll(LINK_RE)].map(([, label, href]) => ({ label, href }));

const isNoneNote = (body: string): boolean => /^no configuration\.?$/i.test(body.trim());

export function parseDocSections(md: string): DocSections {
  const out: DocSections = {
    title: '',
    sourcePath: '',
    lead: '',
    lookHere: [],
    notHere: [],
    howItWorks: '',
    changingIt: '',
    pitfalls: [],
    configuration: '',
    sections: []
  };
  if (!md) return out;

  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const leadLines: string[] = [];
  let current: { heading: string; lines: string[] } | null = null;
  const flush = () => {
    if (!current) return;
    out.sections.push({ heading: current.heading, slug: slugify(current.heading), body: current.lines.join('\n').trim() });
  };

  for (const line of lines) {
    const h1 = /^#\s+(.+?)\s*$/.exec(line);
    const h2 = /^##\s+(.+?)\s*$/.exec(line);
    if (h1 && !current && !out.title) {
      const m = /^(.*?)\s*\(`([^`]+)`\)\s*$/.exec(h1[1]);
      out.title = (m ? m[1] : h1[1]).trim();
      out.sourcePath = m ? m[2] : '';
    } else if (h2) {
      flush();
      current = { heading: h2[1], lines: [] };
    } else if (current) {
      current.lines.push(line);
    } else {
      leadLines.push(line);
    }
  }
  flush();
  out.lead = leadLines.join('\n').trim();

  for (const s of out.sections) {
    const key = s.heading.toLowerCase();
    if (key.startsWith('look here')) out.lookHere = listItems(s.body);
    else if (key.startsWith('not here')) out.notHere = listItems(s.body).map(text => ({ text, links: docLinks(text) }));
    else if (key.startsWith('how it works')) out.howItWorks = s.body;
    else if (key.startsWith('changing')) out.changingIt = s.body;
    else if (key.startsWith('contracts')) out.pitfalls = listItems(s.body);
    else if (key.startsWith('configuration')) out.configuration = isNoneNote(s.body) ? '' : s.body;
  }
  return out;
}

const cache = new WeakMap<GraphNode, { md: string; sections: DocSections }>();

/** Parsed doc sections of a node, cached until its markdown changes. */
export function docSectionsOf(node: GraphNode): DocSections {
  const md = node.raw_markdown || '';
  const hit = cache.get(node);
  if (hit && hit.md === md) return hit.sections;
  const sections = parseDocSections(md);
  cache.set(node, { md, sections });
  return sections;
}
