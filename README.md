# Knowledge Graph

![Version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Ftugapse%2Fknowledge-graph%2Fmaster%2Fpackage.json&query=%24.version&label=version&color=orange)
![Angular](https://img.shields.io/badge/angular-21-red)
![Python](https://img.shields.io/badge/python-3.10%2B-blue)

A small 3D viewer for the project knowledge that [JARVIS AI](https://github.com/tugapse/ai) generates.
Point it at the knowledge, fly around your codebase, click things.

**[Live demo](https://tugapse.github.io/knowledge-graph/)**: the viewer running on its own code (this repo's knowledge, written by JARVIS), no install needed.

![The whole JARVIS codebase as a 3D graph, with subsystem badges floating over the scene](docs/screenshots/overview.jpg)

---

## Why

[JARVIS AI](https://github.com/tugapse/ai) can document a project for its agents (`ai knowledge build`).
The model reads every source file once and writes down what the file does, its dependencies,
every symbol in it (signature, parameters, return value, side effects, what it calls) and a Markdown
doc. The agents love it. Me, not so much: it's hundreds of JSON files,
and you can't *see* a codebase by reading JSON one file at a time.

So I wanted to look at it. Not a table, a proper graph you can rotate and zoom into, with modules
grouped by subsystem, dependencies as links, and the docs one click away. And since the assistant
is called JARVIS, it had to look like a holographic HUD from a lab in Malibu.

It started in November 2026 as a plain HTML + JavaScript viewer (JARVIS still has a copy in its
`docs/` folder). It has since moved into its own repo, been rewritten in Angular, and picked up a
proper inspector, search and a style panel along the way.

It's a pet project: a side tool for a side project, built for fun. It's not a product, and it
changes whenever I feel like it. It's open source in case it's useful or fun for someone else.

## What it can do today

- **3D graph** of the whole project: nodes orbit their subsystem, subsystems orbit each other.
- **Floating labels**: cluster badges and node names hover over the scene. Click a badge to focus a whole subsystem.
- **Inspector** with three tabs:
  - *Overview*: purpose, the questions the file answers ("Look here to"), contracts & pitfalls,
    configuration, side effects, *Depends on* / *Used by* lists you can filter by relation, what
    the file does *not* handle, external packages and env vars.
  - *Symbols*: every class, method, function and constant as a filterable tree, with signature,
    parameters, return value, raises, side effects and calls. Calls that resolve to another file
    (or to a symbol in the same file) are links.
  - *Docs*: the Markdown JARVIS wrote, with a section bar to jump around.
  - `A−` / `A+` resize the inspector's text on the fly (also `Ctrl −` / `Ctrl +`), remembered per browser.
- **Search** with `/` or `Ctrl+K` over file names, symbol names, the "Look here to" questions,
  summaries, docs and symbol descriptions. Multi-word queries match prose word by word, so
  "terminal ui mode" finds *How do I switch from terminal interaction to a different UI mode?*.
- **Style panel** and **per-project config file**: colors, sizes, opacities, link particles, labels,
  physics and the panels' text size, tuned live in the browser or kept in a `graph-config.json`
  next to the project's knowledge (`--init-config` writes one with every setting).
- **Fills in the gaps**: turns the symbols' calls into `calls` links between files, and adds `see`
  links (marked `DOCS`) to the files a doc points to under *Not here*.
- **Live or static**: a local server that re-reads the knowledge on every refresh, a static bundle
  you can drop on any web server, or just new data for a viewer that's already built.

## Status

- Personal project, one maintainer, developed in bursts. Expect breaking changes.
- Developed on Linux. Nothing here should be Linux-only, but nothing else gets tested either.
- It's made for JARVIS's knowledge format. Anything that writes the same [files](GUIDE.md#7-the-input-format) works too.
- How good the graph looks depends a lot on how good the knowledge is, which depends on the model
  that built it.

---

## Getting started

You'll need **Python 3.10+** and **Node.js/npm**, and a project documented by JARVIS
(`ai knowledge build` writes a folder with `knowledge/`, `symbols/` and `docs/`).

```bash
git clone https://github.com/tugapse/knowledge-graph.git
cd knowledge-graph
./run.sh -k ~/Ai-dev/knowledge/my-project
```

The first run installs the npm dependencies, builds the client, starts a server on
<http://localhost:8080> and opens your browser. The server re-reads the knowledge on every refresh,
so rebuild it with JARVIS and press F5.

Everything else is in the **[Guide](GUIDE.md)**:

| I want to... | Guide |
| --- | --- |
| Run it on a project, other ports, other folders | [Run it on a project](GUIDE.md#2-run-it-on-a-project) |
| Build a static site, put it on GitHub Pages | [Build a static site](GUIDE.md#3-build-a-static-site) |
| Use only the viewer, without Node | [Use only the viewer](GUIDE.md#4-use-only-the-viewer) |
| Give a project its own colors and layout | [Configure it](GUIDE.md#5-configure-it) |
| Know what each file JARVIS writes holds | [The input format](GUIDE.md#7-the-input-format) |
| Work on the viewer itself | [Working on the viewer](GUIDE.md#8-working-on-the-viewer) |
| Fix something that looks wrong | [Troubleshooting](GUIDE.md#9-troubleshooting) |
| See every flag | [CLI reference](GUIDE.md#10-cli-reference) |

The short version:

```bash
K=~/Ai-dev/knowledge/my-project
./run.sh -k $K                        # serve on :8080
./run.sh -k $K -b ./dist/site         # static site instead of a server
./run.sh -k $K --export ./my-graph    # only data.json + config.json, for a viewer already built there
cd $K && /path/to/run.sh --init-config  # graph-config.json with every setting, picked up automatically
```

---

## A quick tour

**Getting around.** Left drag rotates, right drag pans, scroll zooms. Click a node or a cluster
badge to focus it; the camera flies over and everything unrelated fades out. `Esc` deselects,
**Re-center view** resets the camera.

**The inspector.** *Overview* is the file at a glance: cluster breadcrumbs, type, links, symbol
count, what it's for, the questions it answers and the pitfalls to know before touching it, then
the two lists that matter most. *Depends on / Calls* is what this file needs; *Used by* is what
breaks if you change it. Click any entry to jump there, and **Back** to return. *Symbols* lists
everything defined in the file; open one for its signature, parameters, returns, side effects and
calls, and click a call to jump to it. *Docs* is the Markdown JARVIS wrote. `A−` / `A+` in the
header make the inspector's text smaller or bigger, for a laptop one day and a big monitor the next.

![A file selected: its links fan out in the scene and the inspector's Overview shows its purpose, the questions it answers and its pitfalls](docs/screenshots/inspector.jpg)

![The Symbols tab: every class, method and constant of the file, one opened with its signature, parameters, side effects and clickable calls](docs/screenshots/symbols.jpg)

**Search.** `/` or `Ctrl+K` anywhere. It matches file names first, then symbol names, paths, the
"Look here to" questions, types, clusters, summaries, docs and symbol descriptions, and tells you
why each result matched. Picking a symbol opens it in the *Symbols* tab.

**Style panel.** Everything visual is a knob: node colors by type, link colors by relation, cluster
level colors, sizes, opacities on selection, particles, labels, background, physics and the text
size of the panels (*Interface*). It's saved in your browser, on top of the project's
[config file](GUIDE.md#5-configure-it), and **Reset all** goes back to that file.

**Live vs static.** In server mode `data.json` is rebuilt on every refresh, so run
`ai knowledge build` in another terminal and just hit F5. The static bundle is a snapshot, good for
sharing or hosting next to the project.

---

## The input format

Three trees JARVIS writes next to each other, one file per source file: `knowledge/` (what the file
is and what it depends on), `symbols/` (every class, function and constant in it) and `docs/` (a
Markdown doc with a fixed layout). The loader merges them into one graph, turns the symbols' calls
into `calls` links and the docs' "Not here" pointers into `see` links. The fields and what happens
to them are in the [Guide](GUIDE.md#7-the-input-format).

---

## How it's organised

```
 Python (stdlib)   run.sh → main.py → graph_loader.py → data.json
                                    → config_file.py  → config.json (--config, --init-config)
                                    → server.py (serves the client, data.json and config.json)
                                    → frontend.py (npm ci / npm run build)
 Angular client    viewport (3D scene) · HUD (labels, top bar) · search · inspector · style panel
                   services: graph state · cluster hierarchy · persisted style
```

```
server/            Python loader + server
src/components/    graph-viewport · graph-hud · graph-search · graph-inspector · graph-style-panel
src/services/      state, hierarchy and style services
src/core/          models, default style (default-style.json), doc parsing, client-side normalization
tests/             Python tests for the loader and the config file
docs/              the live demo: a built viewer + data.json (GitHub Pages)
.agents/knowledge/ this repo's own knowledge, written by JARVIS (./run.sh -k .agents/knowledge)
graph-config.example.json   every viewer setting with its default
public/data.json   sample data for the dev server
```

Working on the viewer itself (dev server with hot reload, tests, build): see
[Working on the viewer](GUIDE.md#8-working-on-the-viewer).

## Built on

- [3d-force-graph](https://github.com/vasturiano/3d-force-graph) by Vasco Asturiano does the heavy
  lifting: the 3D scene, the force layout and the link particles, rendered with [three.js](https://threejs.org/).
- [Angular](https://angular.dev/) for the client, and [marked](https://marked.js.org/) to render the docs in the inspector.

## What's next

No big promises. The focus for now is:
- making it handle bigger projects without turning into a hairball;
- quality-of-life improvements (to be defined as I go).

## Contact

**Maintainer:** Fabio Almeida · tugapse@gmail.com
