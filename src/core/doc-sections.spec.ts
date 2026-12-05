import { describe, it, expect } from 'vitest';
import { docSectionsOf, parseDocSections, slugify } from './doc-sections';

const MD = `# AgentIO (\`src/ai/agents/agent_io.py\`)

This file defines the abstract interface.

## Look here to
- How do I switch UI mode?
- Where are tool prompts shown?

## Not here
- Terminal display: handled by [ai/agents/terminal_ui.py](/ai/agents/terminal_ui.md).
- The AgentEvent structure: defined here.

## How it works
### Base flow
1. The orchestrator emits an event.

## Changing it
1. Edit \`ConsoleIO.emit()\`.

## Contracts & pitfalls
- \`ConsoleIO\` ignores \`LLM_REQUEST\`.
- Empty input ends the turn.

## Configuration
No configuration.
`;

describe('parseDocSections', () => {
  const doc = parseDocSections(MD);

  it('splits the title and source path out of the H1', () => {
    expect(doc.title).toBe('AgentIO');
    expect(doc.sourcePath).toBe('src/ai/agents/agent_io.py');
    expect(doc.lead).toBe('This file defines the abstract interface.');
  });

  it('reads the list sections', () => {
    expect(doc.lookHere).toEqual(['How do I switch UI mode?', 'Where are tool prompts shown?']);
    expect(doc.pitfalls).toHaveLength(2);
    expect(doc.notHere).toHaveLength(2);
    expect(doc.notHere[0].links).toEqual([{ label: 'ai/agents/terminal_ui.py', href: '/ai/agents/terminal_ui.md' }]);
    expect(doc.notHere[1].links).toEqual([]);
  });

  it('keeps prose sections and treats "No configuration." as empty', () => {
    expect(doc.howItWorks).toContain('### Base flow');
    expect(doc.changingIt).toContain('ConsoleIO.emit()');
    expect(doc.configuration).toBe('');
    expect(doc.sections.map(s => s.heading)).toEqual([
      'Look here to',
      'Not here',
      'How it works',
      'Changing it',
      'Contracts & pitfalls',
      'Configuration'
    ]);
    expect(doc.sections[4].slug).toBe(slugify('Contracts & pitfalls'));
  });

  it('copes with empty or heading-less markdown', () => {
    expect(parseDocSections('').sections).toEqual([]);
    expect(parseDocSections('just text').lead).toBe('just text');
  });
});

describe('docSectionsOf', () => {
  it('caches per node and re-parses when the markdown changes', () => {
    const node = { id: 'a', raw_markdown: MD };
    const first = docSectionsOf(node);
    expect(docSectionsOf(node)).toBe(first);
    node.raw_markdown = '# Other (`x.py`)';
    expect(docSectionsOf(node).title).toBe('Other');
  });
});
