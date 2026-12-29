# Guide

How to run the viewer on your project, build a static site, use only the viewer, and make it look
the way you want. For what the project is and why it exists, see the [README](README.md).

- [1. What you need](#1-what-you-need)
- [2. Run it on a project](#2-run-it-on-a-project)
- [3. Build a static site](#3-build-a-static-site)
- [4. Use only the viewer](#4-use-only-the-viewer)
- [5. Configure it](#5-configure-it)
- [6. Using the viewer](#6-using-the-viewer)
- [7. The input format](#7-the-input-format)
- [8. Working on the viewer](#8-working-on-the-viewer)
- [9. Troubleshooting](#9-troubleshooting)
- [10. CLI reference](#10-cli-reference)

---

## 1. What you need

| For | You need |
| --- | --- |
| Running the server, building sites | **Python 3.10+** (standard library only) and **Node.js / npm** (builds the client once) |
| Only refreshing the data of a site that's already built (`--export`) | Python 3.10+ |
| Only looking at a site someone built | Any static web server, or a browser and `python3 -m http.server` |

And the knowledge itself: the folder [JARVIS AI](https://github.com/tugapse/ai) writes for a project
with `ai knowledge build`. It holds three folders:

```
my-project/
  knowledge/   what each file is and what it depends on
  symbols/     every class, function and constant in each file
  docs/        a Markdown doc per file
```

The examples below use `K=~/Ai-dev/knowledge/my-project` for that folder.

```bash
git clone https://github.com/tugapse/knowledge-graph.git
cd knowledge-graph
```

---

## 2. Run it on a project

```bash
./run.sh -k $K
```

The first run installs the npm dependencies, builds the client (a minute or so), starts a server on
<http://localhost:8080> and opens your browser. Later runs reuse that build and start right away.

- `-k` is the folder JARVIS wrote (or its `knowledge/` folder), or a project that keeps it in
  `.agents/knowledge`. `docs/` and `symbols/` are found next to `knowledge/` when they exist (none
  otherwise); `-d` and `-s` point somewhere else when they live elsewhere.
- Without `-k`, the current folder is used, so from the project (or the knowledge folder) `run.sh`
  is enough:

  ```bash
  cd ~/Code/my-project && /path/to/knowledge-graph/run.sh   # reads .agents/knowledge
  ```

- **It's live.** The server re-reads the knowledge (and the config file) on every page load. Run
  `ai knowledge build` again in another terminal and press F5.
- `-p 9000` serves on another port. `-r src/ai` strips a deeper root so the clusters start below it
  (`src`, `app` and `lib` are always stripped, and so is a top folder every file shares).
- After pulling a new version of the viewer, run once with `--rebuild-client` so the client is
  rebuilt.

---

## 3. Build a static site

A static site is the viewer plus a snapshot of the knowledge: plain files you can put on any web
server, GitHub Pages included, with no Python behind it.

```bash
./run.sh -k $K -b ./dist/site
```

This runs `npm run build`, copies the client into `dist/site/` and writes `data.json` (the graph)
and `config.json` (your [config file](#5-configure-it), or `{}`) next to it. `-b` without a folder
uses `./dist/site`.

To look at it, serve the folder; opening `index.html` straight from disk doesn't work, because the
browser won't let the page load `data.json` from `file://`:

```bash
python3 -m http.server -d dist/site 8000     # → http://localhost:8000
```

The site uses a relative `base href`, so it also works from a sub-path
(`https://example.com/tools/graph/`).

**Refreshing the data of a site you already built.** The client doesn't change when the knowledge
does, so skip the build:

```bash
./run.sh -k $K -b ./dist/site --skip-client-build    # reuses the existing client build
./run.sh -k $K --export ./dist/site                   # only data.json + config.json, no npm at all
```

**Publishing on GitHub Pages.** Build into the folder Pages serves (this repo uses `docs/`), commit
it, and in the repo settings point Pages at that folder:

```bash
./run.sh -k $K -b docs
```

Each build leaves the old `main-*.js` / `styles-*.css` behind (their names change with every
build); delete the ones `index.html` no longer references.

---

## 4. Use only the viewer

You don't need Node or the Angular toolchain to use the viewer: a built client is just files, and
this repo ships one in [`docs/`](docs) (the [live demo](https://tugapse.github.io/knowledge-graph/)).
Give it your own data:

```bash
cp -r docs ~/my-graph                    # a ready-made viewer
rm -rf ~/my-graph/screenshots            # (README images, not needed)
./run.sh -k $K --export ~/my-graph       # writes data.json + config.json for your project
python3 -m http.server -d ~/my-graph 8000
```

`--export` only runs the Python loader, so this works on a machine without npm. Re-run it whenever
the knowledge changes, then refresh the page.

The viewer only needs three files next to `index.html`:

| File | What it is |
| --- | --- |
| `data.json` | The graph: `{ "nodes": [...], "links": [...] }`, as written by `-b` or `--export`. |
| `config.json` | Optional. Your [config file](#5-configure-it) with the `$` notes stripped. Missing = built-in defaults. |
| the client | `index.html`, `main-*.js`, `styles-*.css`, `favicon.ico`. |

So anything that can produce `data.json` in the same shape can drive the viewer, without the Python
loader at all.

---

## 5. Configure it

Every visual and layout setting can come from a JSON file, so each project keeps its own look:
colors, node sizes, link widths and opacities, particles, labels, the panels' text size, the tree
layout and the physics of the cluster layout.

### Create the file

```bash
cd $K
/path/to/knowledge-graph/run.sh --init-config        # writes ./graph-config.json
```

It holds **every setting with its default** and a `$comment` note in each section explaining the
keys. Change what you want and delete the rest: anything left out keeps the built-in default.
`--init-config other.json` writes somewhere else; `--force` overwrites an existing file.
[`graph-config.example.json`](graph-config.example.json) in this repo is the same full file.

### Where the viewer looks for it

1. `-c FILE`, when given.
2. `graph-config.json` in the folder you run `run.sh` from.
3. `graph-config.json` in the knowledge folder (`-k`).

So once the file sits in the project's knowledge folder, every run (and every `-b` / `--export`)
picks it up with no flag. The terminal shows which file was used: `[OK] Config: ...`.

The server re-reads the file on every page load: edit, save, F5. A typo that breaks the JSON
doesn't stop the server; it prints the error and serves the defaults until the file is fixed.
At startup, a missing or broken file stops the run with a message instead.

### What wins

From weakest to strongest:

1. The built-in defaults ([`src/core/default-style.json`](src/core/default-style.json)).
2. The config file.
3. What you change in the browser's **STYLE** panel. That's saved per browser (`localStorage`),
   and only the values you actually touched; everything else keeps following the file.

**RESET ALL** in the style panel (or **reset section**) drops the browser's changes and goes back to
the file.

### Every setting

Colors are `#rrggbb`, opacities go from `0` to `1`.

**`ui`**

| Key | Default | What it does |
| --- | --- | --- |
| `textSize` | `12` | Normal text size of the panels in px. Headings, labels and small print scale with it. The inspector's `A−` / `A+` zoom multiplies it. |

**`scene`**

| Key | Default | What it does |
| --- | --- | --- |
| `background` | `#030a13` | Background of the 3D scene. |
| `focusedNodeColor` | `#ffffff` | Color of the selected node. |

**`nodeColors`**: node color by the file's type.

| Key | Default | Used for types |
| --- | --- | --- |
| `module` | `#00f0ff` | module, script |
| `class` | `#a855f7` | class, controller |
| `function` | `#00ffaa` | function, utility, directive |
| `service` | `#ffaa00` | service |
| `interface` | `#38bdf8` | interface, model |
| `default` | `#64748b` | anything else, external packages included |

**`levelColors`**: cluster badge color by depth, `"1"` (top-level subsystems) to `"10"`.
Defaults: cyan, purple, amber, pink, green, orange, blue, red, teal, indigo.

**`linkColors`**: link color by relation.

| Key | Default | Used for relations |
| --- | --- | --- |
| `imports` | `#a855f7` | imports |
| `calls` | `#00ffaa` | calls (from the symbols), extends |
| `inherits` | `#ffaa00` | inherits, depends_on |
| `uses` | `#f472b6` | see / uses (links found in the docs, marked `DOCS`) |
| `default` | `#00f0ff` | anything else |

**`sizes`** (and `resolution`)

| Key | Default | What it does |
| --- | --- | --- |
| `focused` | `14` | The selected node. |
| `highlighted` | `7` | Its direct neighbors. |
| `semiHighlighted` | `5.2` | The rest of its cluster. |
| `searchMatch` | `10` | Nodes matching the search. |
| `module` | `7` | Module nodes at rest. |
| `default` | `3.8` | Every other node at rest. |
| `resolution` (top level) | `18` | Sphere detail. Higher is rounder and slower. |

**`opacities`**: how nodes fade while something is selected.

| Key | Default | Nodes |
| --- | --- | --- |
| `sameCluster` | `0.55` | in the selection's cluster |
| `sameRoot` | `0.2` | in the same top-level subsystem |
| `unrelated` | `0.08` | everything else |

**`linkOpacities`**

| Key | Default | Links |
| --- | --- | --- |
| `idle` | `0.2` | all of them, when nothing is selected (low, so a dense graph doesn't turn into a hairball) |
| `focused` | `1` | of the selected node |
| `internalCluster` | `0.8` | inside the focused cluster |
| `siblingCluster` | `0.4` | between sibling clusters |
| `unrelated` | `0.14` | everything else |

**`linkWidths`**: `base` `1.2`, `highlighted` `3` (links of the selection), `searchMatch` `1.8`.

**`particles`**: the dots that run along links.

| Key | Default | What it does |
| --- | --- | --- |
| `idleCount` / `highlightedCount` / `searchCount` | `2` / `4` / `2` | Particles per link at rest / on the selection's links / on search matches. `0` hides them. |
| `width` / `highlightedWidth` | `1.5` / `2.5` | Particle size. |
| `speed` / `highlightedSpeed` | `0.005` / `0.012` | How fast they travel. |

**`labels`**: the names floating over the scene.

| Key | Default | What it does |
| --- | --- | --- |
| `pillFontSize` | `13` | Node name labels. |
| `badgeFontSize` | `14` | Cluster badges. |
| `activeScale` | `1.2` | Size boost of the labels at the focused level (the focused cluster's badge, the selection's labels). |
| `activeOpacity` / `childOpacity` / `fadedOpacity` | `1` / `0.88` / `0.4` | Label opacity: the focused level, clusters nested inside it, ancestors and unrelated ones. |
| `maxPills` | `40` | Most node labels shown at once (selection's neighbors, a focused cluster or search results). When more nodes qualify, the nodes sitting directly in the focused cluster come first, then its sub-clusters level by level (the deepest last), the most connected first within a level; nodes off screen don't take a slot. |

**`dag`**: a tree layout instead of clusters.

| Key | Default | What it does |
| --- | --- | --- |
| `enabled` | `false` | Turn the tree layout on. |
| `mode` | `radialout` | `td`, `bu`, `lr`, `rl`, `zout`, `zin`, `radialout` or `radialin`. |
| `distance` | `350` | Distance between tree levels. |

**`physics`**: the cluster layout. Changing these re-runs the simulation.

| Key | Default | What it does |
| --- | --- | --- |
| `charge` | `-600` | How hard every node pushes every other node away. More negative = everything further apart. |
| `chargeRange` | `300` | How far the repulsion reaches. Short range spreads the nodes of a cluster without pushing whole clusters apart; `0` = no limit (clusters drift further apart). |
| `clusterGravity.alpha` | `0.08` | How hard nodes are pulled back toward their cluster. |
| `clusterGravity.stopRadiusBase` / `stopRadiusScale` | `150` / `34` | Inside `base + √nodes × scale` of the cluster centre the pull stops, so nodes move freely. |
| `clusterSpacing.base` / `perSqrtNode` | `50` / `16` | No two nodes of a cluster closer than `base + √nodes × perSqrtNode`: 112 for a 15-node cluster, 174 for 60 nodes, so bigger clusters spread more. Raise these when labels pile up. |
| `clusterSpacing.strength` | `0.6` | How hard overlapping nodes are pushed apart. `0` turns the spacing off. |
| `links.distance.internal` | `220` | Link length inside a cluster. |
| `links.distance.l2Sibling` / `l1Sibling` | `200` / `300` | Between clusters sharing a level-2 / level-1 parent. |
| `links.distance.external` | `440` | Between unrelated clusters. |
| `links.strength.internal` / `l1Sibling` / `external` | `0.15` / `0.09` / `0.01` | How hard those links pull (0..1). |
| `orbits.base."1"` … `"10"` | `110`, `80`, `55`, … | How far a cluster of that level sits from its parent: `base + √nodes × scale`. Lower = clusters closer together. |
| `orbits.scale."1"` … `"10"` | `45`, `26`, `18`, … | |

### Examples

A light theme:

```json
{
  "scene": { "background": "#f1f5f9", "focusedNodeColor": "#0f172a" },
  "nodeColors": { "module": "#0284c7", "class": "#7c3aed", "default": "#94a3b8" },
  "linkOpacities": { "idle": 0.35 }
}
```

Big project, labels piling up:

```json
{
  "physics": {
    "clusterSpacing": { "base": 70, "perSqrtNode": 22 },
    "links": { "distance": { "internal": 280 } }
  },
  "labels": { "maxPills": 25 }
}
```

Calmer graph for a screen share:

```json
{
  "particles": { "idleCount": 0, "highlightedCount": 2 },
  "linkOpacities": { "idle": 0.1 }
}
```

The panels' theme (the cyan HUD) is not part of the config file; it lives in `src/styles.scss`.

---

## 6. Using the viewer

| Do | How |
| --- | --- |
| Rotate / pan / zoom | Left drag / right drag / scroll |
| Focus a file | Click its node or its label |
| Focus a cluster | Click its badge |
| Search | `/` or `Ctrl+K`, arrows to move, `Enter` to open |
| Deselect | `Esc` |
| Reset the camera | **RE-CENTER VIEW** |
| Bigger / smaller inspector text | `A+` / `A−` in the inspector header, or `Ctrl +` / `Ctrl −` / `Ctrl 0` inside it |

**Inspector.** *Overview* is the file at a glance: what it's for, the questions it answers, the
pitfalls, then *Depends on / Calls* (what it needs) and *Used by* (what breaks if it changes). The
chips above them filter by relation. *Symbols* lists everything defined in the file; open one for
its signature, parameters, returns, side effects and calls, and click a call to jump to it.
*Docs* is the whole Markdown doc, with a bar to jump between sections. **BACK** walks back through
what you opened.

**Search** matches file names, symbol names (`AgentIO.emit`, or just `emit`), paths, the "Look here
to" questions, summaries, docs and symbol descriptions. Multi-word queries match prose word by word.

**Style panel** (**STYLE**, top left): every setting from [section 5](#every-setting) as a slider or
a color picker, applied live.

---

## 7. The input format

What the loader reads, one file per source file in each folder (`.state.json` files are JARVIS
bookkeeping and are ignored).

**`knowledge/ai/agents/agent_io.json`**

```jsonc
{
  "component": {
    "name": "agent_io",
    "type": "module",                          // the node type (and color)
    "source_path": "/ai/agents/agent_io.py",
    "doc_path": "/ai/agents/agent_io.json"     // read as docs/ai/agents/agent_io.md
  },
  "vector_memory": { "semantic_summary": "Defines the AgentIO interface ..." },
  "graph_edges": [
    { "source": "/ai/agents/agent_io.py", "target": "/ai/agents/terminal_ui.py", "relation": "imports" }
  ],
  "metadata": {
    "external_dependencies": ["tiktoken"],     // become EXTERNAL nodes
    "environment_variables": ["AI_ASSISTANT_DIRECTORY"],
    "has_side_effects": true
  }
}
```

**`symbols/ai/agents/agent_io.json`**

```jsonc
{
  "source_path": "/ai/agents/agent_io.py",
  "symbols": [
    {
      "name": "AgentIO.request_permission",
      "label": "Method",                       // Class, Method, Function, Constant, ...
      "parent": "AgentIO",                     // owner for members, base class for classes
      "signature": "def request_permission(self, tool: str, params: Dict[str, Any]) -> str:",
      "description": "Asks the user whether a gated tool may run ...",
      "params": { "tool": "The name of the tool ...", "params": "..." },
      "returns": "'y', 'n' or 'a'",
      "raises": [],
      "side_effects": "",
      "calls": ["ai.agents.tool_preview.describe_tool_request"],
      "docstring_drift": ""                    // shown as a docstring note when filled
    }
  ]
}
```

**`docs/ai/agents/agent_io.md`**: `# Title (`path`)`, a lead paragraph, then `## Look here to`,
`## Not here`, `## How it works`, `## Changing it`, `## Contracts & pitfalls` and
`## Configuration`.

What happens to it:

- **One name per thing.** Paths and imports become one key (`src/ai/agents/agent_io.py` and
  `ai.agents.agent_io` are both `ai/agents/agent_io`).
- **Clusters.** Folders become nested clusters (`AGENTS`, `AGENTS / CHAT_UI`); third-party packages
  go under `EXTERNAL`.
- **Links.** Edges resolve through an alias table; unknown targets fall back to their parent module
  or become an external placeholder. Duplicates and self-loops are dropped.
- **Calls.** Each symbol's `calls` are matched against every symbol in the project. A call that
  points at exactly one symbol in another file becomes a `calls` link.
- **See.** Links under a doc's `## Not here` become `see` links, unless the files are linked already.

---

## 8. Working on the viewer

Run the Python server for the data and the Angular dev server for hot reload; `proxy.conf.json`
sends `/data.json`, `/config.json` and `/api` to port 8080.

```bash
npm install
./run.sh -k $K        # terminal 1: data on :8080
npm start             # terminal 2: client on :4200 with hot reload
```

```bash
npm test                              # Angular tests (Vitest)
python3 -m unittest discover tests    # loader and config tests
npm run build                         # → dist/knowledge-graph/browser
```

To look at the viewer's own code, open the knowledge JARVIS wrote for this repo:

```bash
./run.sh -k .agents/knowledge
```

When you change a default in `src/core/default-style.json`, regenerate the example file (a test
fails until you do):

```bash
./run.sh --init-config graph-config.example.json --force
```

---

## 9. Troubleshooting

| Symptom | Fix |
| --- | --- |
| `'npm' not found` | Install Node.js, or skip the client build: use the prebuilt viewer and `--export` ([section 4](#4-use-only-the-viewer)). |
| `Address already in use` | Another server is on that port: `-p 9000`, or stop the old one. |
| The page is blank when opened from disk | Serve the folder over HTTP ([section 3](#3-build-a-static-site)); browsers block `data.json` on `file://`. |
| Changes to the viewer don't show up | The server reuses the old client build: run once with `--rebuild-client`. |
| The graph is squeezed into a ball | It was loaded in a background tab, where the browser pauses the layout. Press F5 with the tab visible. |
| Labels pile up in big clusters | Raise `physics.clusterSpacing.base` / `perSqrtNode`, or lower `labels.maxPills` ([section 5](#5-configure-it)). |
| A big cluster shows only some labels | That's `labels.maxPills`: the top of the cluster gets labels first. Raise it to see more. |
| Config changes don't apply | Check the terminal for a config error; a value you changed in the style panel overrides the file (press **RESET ALL**). |
| `[Aviso] Ficheiro markdown não encontrado` | That file has no doc in `docs/`. The node still shows, without the doc sections. |
| Most nodes sit in `CORE` | Files at the top of the tree land there. Try `-r` with the folder that holds the real subsystems. |

---

## 10. CLI reference

`./run.sh --help` prints this too. Set `PYTHON_ENTRY` to use another Python.

| Flag | Default | What it does |
| --- | --- | --- |
| `-k`, `--knowledge DIR` | `.` | The JARVIS knowledge folder (holding `knowledge/`, `symbols/`, `docs/`), or its `knowledge/` folder. |
| `-d`, `--docs DIR` | `docs/` next to `knowledge/` | Markdown docs. |
| `-s`, `--symbols DIR` | `symbols/` next to `knowledge/` | Symbol files. |
| `-c`, `--config FILE` | `graph-config.json` in `.`, then in `-k` | Viewer settings ([section 5](#5-configure-it)). |
| `--init-config [FILE]` | `./graph-config.json` | Write a config file with every setting and exit. |
| `--force` | | With `--init-config`: overwrite. |
| `-p`, `--port N` | `8080` | Server port. |
| `-r`, `--root PATH...` | | Extra path prefixes to strip before grouping into clusters. |
| `-b`, `--build [DIR]` | `./dist/site` | Build a static site instead of serving. |
| `--skip-client-build` | | With `-b`: reuse the existing client build. |
| `--export DIR` | | Only write `data.json` + `config.json` into `DIR` (for a viewer already there). No npm. |
| `--rebuild-client` | | Server mode: rebuild the client even if a build exists. |
