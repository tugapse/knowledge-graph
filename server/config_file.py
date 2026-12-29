#!/usr/bin/env python3
"""
The viewer config file: a JSON object with any part of the style settings (colors, sizes, labels,
physics, ...). The client merges it over its built-in defaults, which live in
src/core/default-style.json, so the file written by --init-config always matches the viewer.
"""
import json
import sys
from pathlib import Path
from typing import Optional

GREEN = "\033[0;32m"
YELLOW = "\033[1;33m"
RED = "\033[0;31m"
NC = "\033[0m"

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_STYLE_PATH = PROJECT_ROOT / "src" / "core" / "default-style.json"

#: Picked up automatically (current folder, then the knowledge folder) when -c is not given.
CONFIG_FILENAME = "graph-config.json"

TOP_COMMENT = (
    "Knowledge Graph viewer settings. Every key is optional: delete what you don't change and the "
    "built-in default is used. Colors are #rrggbb. Settings changed in the browser's style panel stay "
    "on top of this file; 'RESET ALL' there goes back to it. Keys starting with $ are notes."
)

#: One note per section, written as "$comment" inside it (the viewer ignores unknown keys).
SECTION_DOCS = {
    "ui": "Panels. textSize = normal text size in px; headings and labels scale with it.",
    "scene": "Background color and the color of the selected node.",
    "nodeColors": "Node color by type: module (module, script), class (class, controller), "
                  "function (function, utility, directive), service, interface (interface, model), "
                  "default (anything else, external packages included).",
    "levelColors": "Cluster badge color by depth: 1 = top-level subsystems, 2 = their sub-clusters, ...",
    "linkColors": "Link color by relation: imports, calls (calls, extends), inherits (inherits, depends_on), "
                  "uses (see / uses links found in the docs), default (anything else).",
    "sizes": "Node sizes: focused (selected), highlighted (its neighbors), semiHighlighted (same cluster), "
             "searchMatch, module (module nodes at rest), default (everything else at rest).",
    "resolution": "Sphere detail of the nodes (higher = rounder, slower).",
    "opacities": "Node opacity while something is selected: sameCluster, sameRoot (same top-level "
                 "subsystem), unrelated (0..1).",
    "linkOpacities": "Link opacity: idle (nothing selected), focused (links of the selection), internalCluster, "
                     "siblingCluster, unrelated (0..1).",
    "linkWidths": "Link widths: base, highlighted (links of the selection), searchMatch.",
    "particles": "Particles that run along links: counts, widths and speeds, idle vs highlighted.",
    "labels": "Floating labels: pillFontSize (node names), badgeFontSize (cluster badges), activeScale (size "
              "boost at the focused level), activeOpacity / childOpacity / fadedOpacity (0..1: focused level, "
              "nested clusters, the rest), maxPills (most node labels at once; when more qualify, the focused "
              "cluster's own nodes come first, then its sub-clusters level by level, the most connected first).",
    "dag": "Tree layout instead of clusters: enabled, mode (td, bu, lr, rl, zout, zin, radialout, radialin), "
           "distance between levels.",
    "physics": "Cluster layout. charge = how hard every node repels the others (negative); chargeRange = how far that "
               "reaches (0 = everywhere; short keeps clusters close while spreading their nodes). "
               "clusterGravity = pull back to the cluster; nodes move freely within "
               "stopRadiusBase + sqrt(nodes) * stopRadiusScale. clusterSpacing = minimum distance between "
               "nodes of one cluster: base + sqrt(nodes) * perSqrtNode (strength 0 = off). "
               "links.distance / links.strength = link length and pull, inside a cluster (internal), between "
               "sibling clusters (l2Sibling, l1Sibling) and between unrelated ones (external). "
               "orbits = distance of each cluster level from its parent: base[level] + sqrt(nodes) * scale[level].",
}


def default_style() -> dict:
    return json.loads(DEFAULT_STYLE_PATH.read_text(encoding="utf-8"))


def config_template() -> dict:
    """Every setting with its default, plus a $comment note per section."""
    out = {"$comment": TOP_COMMENT}
    for key, value in default_style().items():
        doc = SECTION_DOCS.get(key)
        if isinstance(value, dict) and doc:
            out[key] = {"$comment": doc, **value}
        else:
            if doc:
                out[f"${key}"] = doc
            out[key] = value
    return out


def write_config_template(path: Path, force: bool = False) -> bool:
    if path.exists() and not force:
        print(f"{YELLOW}[!]{NC} {path} already exists. Use --force to overwrite it.")
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(config_template(), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{GREEN}[OK]{NC} Wrote {path}")
    print(f"     Edit it, then run the viewer from {path.parent} (or pass -c {path}).")
    return True


def find_project_config(*folders: Optional[Path]) -> Optional[Path]:
    """The first graph-config.json in `folders` (e.g. the current folder, then the knowledge folder)."""
    for folder in folders:
        if folder and (Path(folder) / CONFIG_FILENAME).is_file():
            return Path(folder) / CONFIG_FILENAME
    return None


def _strip_notes(value):
    if isinstance(value, dict):
        return {k: _strip_notes(v) for k, v in value.items() if not k.startswith("$")}
    return value


def load_view_config(path: Optional[str], strict: bool = True) -> dict:
    """
    Reads the config file. strict: exit on a missing/broken file (startup). Otherwise warn and
    return {} (per request, so a half-saved edit never takes the server down).
    """
    if not path:
        return {}
    error = None
    data = None
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            error = "it must hold a JSON object"
    except FileNotFoundError:
        error = "file not found"
    except json.JSONDecodeError as e:
        error = f"not valid JSON: {e}"
    if error:
        print(f"{RED}[Error]{NC} Config {path}: {error}")
        if strict:
            sys.exit(1)
        return {}
    data = _strip_notes(data)
    if strict:
        print(f"{GREEN}[OK]{NC} Config: {path} ({', '.join(data) or 'empty'})")
    return data
