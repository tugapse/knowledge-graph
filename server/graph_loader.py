#!/usr/bin/env python3
import json
import re
import shutil
import sys
from pathlib import Path
from typing import Optional

GREEN = "\033[0;32m"
YELLOW = "\033[1;33m"
RED = "\033[0;31m"
CYAN = "\033[0;36m"
NC = "\033[0m"

KNOWN_EXTENSIONS = (".py", ".json", ".md")
GENERIC_NAMES = {"__init__", "index", "document", "uuid", "vec3", "this", "navigator", "engine"}
ROOT_PREFIXES: tuple[str, ...] = ("src", "app", "lib")


def configure_root_prefixes(root_folders: Optional[list[str]] = None) -> tuple[str, ...]:
    """
    Configura os prefixos base dinamicamente.
    Ordena por tamanho (decrescente) para garantir que 'src/ai' é avaliado antes de 'src'.
    """
    prefixes = ["src", "app", "lib"]
    # Dá prioridade aos folders passados pelo utilizador
    source_folders = list(root_folders or []) + prefixes
    
    seen = set()
    valid_prefixes = []

    for folder in source_folders:
        folder_clean = str(folder).strip().replace("\\", "/")
        while folder_clean.startswith("./"):
            folder_clean = folder_clean[2:]
        folder_clean = folder_clean.strip("/")
        if not folder_clean:
            continue
        normalized = folder_clean.lower()
        if normalized not in seen:
            valid_prefixes.append(folder_clean)
            seen.add(normalized)

    # ORDENAÇÃO CRÍTICA: Maior string primeiro
    valid_prefixes.sort(key=len, reverse=True)

    global ROOT_PREFIXES
    ROOT_PREFIXES = tuple(valid_prefixes)
    return ROOT_PREFIXES


def _strip_known_prefixes(path_str: str) -> str:
    clean = path_str.strip("/")
    if not clean:
        return ""

    while True:
        stripped = False
        for prefix in ROOT_PREFIXES:
            prefix_norm = prefix.strip("/")
            if not prefix_norm:
                continue
            if clean == prefix_norm or clean.startswith(f"{prefix_norm}/"):
                clean = clean[len(prefix_norm):].lstrip("/")
                stripped = True
                break
        if not stripped:
            break

    return clean.strip("/")


def canonical_key(path_or_import: str) -> str:
    """Normalize any Python import or filesystem path to a canonical graph key."""
    if not path_or_import:
        return ""

    clean = path_or_import.split("#")[0].split("::")[0].strip()
    clean = clean.replace("\\", "/").strip()
    clean = clean.lstrip("./").strip("/")

    # Removemos o hardcode do "src/" daqui pois o _strip_known_prefixes já trata disso dinamicamente
    for prefix in (".KnowledgeGraph/", "KnowledgeGraph/", "site/src/", "site/"):
        if clean == prefix.rstrip("/"):
            return ""
        if clean.startswith(prefix):
            clean = clean[len(prefix):]
            break

    clean = clean.strip("/")

    for ext in KNOWN_EXTENSIONS:
        if clean.endswith(ext):
            clean = clean[:-len(ext)]

    if "/" not in clean and "." in clean and not clean.startswith(("http://", "https://")):
        clean = clean.replace(".", "/")

    if clean.endswith("/__init__") or clean == "__init__":
        clean = clean[:-9] if clean.endswith("/__init__") else ""

    clean = _strip_known_prefixes(clean)
    return clean.strip("/")


def extract_fs_hierarchy(canonical_id: str, is_external: bool = False) -> dict:
    if is_external:
        subsystem = "EXTERNAL"
        return {
            "subsystem": subsystem,
            "subsystem_path": subsystem,
            "path": subsystem,
            "levels": [subsystem],
            "level_1": subsystem,
            "level_2": None,
            "level_3": None,
        }

    clean_id = canonical_id.strip("/")
    if not clean_id:
        subsystem = "CORE"
        return {
            "subsystem": subsystem,
            "subsystem_path": subsystem,
            "path": subsystem,
            "levels": [subsystem],
            "level_1": subsystem,
            "level_2": None,
            "level_3": None,
        }

    # Como o src/ai foi removido no root, "parts" já começa em "core" ou "modules"
    parts = [part for part in clean_id.split("/") if part and part not in {".", "src"}]
    filtered = [part for part in parts if part.lower() not in GENERIC_NAMES]
    
    if not filtered:
        subsystem = "CORE"
    else:
        subsystem = filtered[0].upper()

    return {
        "subsystem": subsystem,
        "subsystem_path": subsystem,
        "path": subsystem,
        "levels": [subsystem],
        "level_1": subsystem,
        "level_2": None,
        "level_3": None,
    }


def read_markdown(md_path: Optional[Path]) -> str:
    if not md_path or not md_path.exists():
        return ""
    try:
        return md_path.read_text(encoding="utf-8")
    except Exception as e:
        print(f"{RED}[Erro no MD]{NC} {md_path.name}: {e}")
        return ""


def _normalize_doc_rel_path(doc_rel_path: str) -> str:
    clean = doc_rel_path.lstrip("/")
    if clean.endswith(".json"):
        clean = f"{clean[:-5]}.md"
    for prefix in (".KnowledgeGraph/", "KnowledgeGraph/"):
        if clean.startswith(prefix):
            clean = clean[len(prefix):]
    return clean


def resolve_md_file(base_d_path: Path, doc_rel_path: str, comp_name: str) -> Optional[Path]:
    if not base_d_path or not base_d_path.exists():
        return None

    clean_path = _normalize_doc_rel_path(doc_rel_path)
    candidates = [base_d_path / clean_path]
    parts = Path(clean_path).parts

    if len(parts) > 1:
        candidates.append(base_d_path.joinpath(*parts[1:]))

    for candidate in candidates:
        if candidate.exists():
            return candidate

    print(f"{YELLOW}[Aviso] Ficheiro markdown não encontrado para componente: {comp_name}{NC}")
    return None


def _looks_like_knowledge(folder: Path, sample: int = 20) -> bool:
    """True when some of the first JSON files in `folder` are JARVIS knowledge files (have "component")."""
    for i, f in enumerate(_json_files(folder)):
        if i >= sample:
            break
        try:
            data = json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            continue
        if isinstance(data, dict) and isinstance(data.get("component"), dict):
            return True
    return False


def resolve_input_dirs(knowledge: str, docs: Optional[str] = None, symbols: Optional[str] = None,
                       warn: bool = False) -> tuple[Path, Optional[Path], Optional[Path]]:
    """
    JARVIS writes <root>/knowledge, <root>/symbols and <root>/docs, by default in the project's
    .agents/knowledge. `knowledge` may be that root, the knowledge folder itself, the project root
    (.agents/knowledge is used) or the folder above the root (its knowledge/ is used); docs/symbols
    default to the sibling folders when they exist.
    """
    given = Path(knowledge)
    # Deepest layouts first, so a root's own knowledge/ is never taken for the whole output.
    for candidate in (given / ".agents" / "knowledge", given / "knowledge", given):
        if (candidate / "knowledge").is_dir():
            root, k_path = candidate, candidate / "knowledge"
            break
    else:
        root, k_path = given.parent, given
        if warn and given.name != "knowledge" and not _looks_like_knowledge(given):
            print(f"{YELLOW}[!]{NC} No JARVIS output found in {given} (expected knowledge/, docs/, "
                      f"symbols/ or .agents/knowledge): reading its JSON files as knowledge.")

    def pick(explicit: Optional[str], name: str) -> Optional[Path]:
        if explicit:
            # -d / -s may point at the JARVIS output itself: use its docs/ or symbols/.
            given_dir = Path(explicit)
            nested = given_dir / name
            if nested.is_dir() and (given_dir / "knowledge").is_dir():
                return nested
            return given_dir
        candidate = root / name
        return candidate if candidate.is_dir() else None

    return k_path, pick(docs, "docs"), pick(symbols, "symbols")


def _json_files(base: Path) -> list[Path]:
    return [p for p in base.glob("**/*.json") if not p.name.startswith(".")]


SYMBOL_FIELDS = ("name", "label", "parent", "signature", "description", "params", "returns",
                 "raises", "side_effects", "calls", "docstring_drift")


def load_symbols(symbols_dir: Optional[Path]) -> dict[str, list[dict]]:
    """canonical file id -> symbols, with empty fields dropped to keep data.json small."""
    result: dict[str, list[dict]] = {}
    if not symbols_dir or not symbols_dir.exists():
        return result
    for file_path in _json_files(symbols_dir):
        try:
            data = json.loads(file_path.read_text(encoding="utf-8"))
        except Exception as e:
            print(f"{RED}[!] Erro ao processar {file_path.name}:{NC} {e}")
            continue
        src = data.get("source_path", "") or str(file_path.relative_to(symbols_dir))
        c_id = canonical_key(src) or Path(src.strip("/")).stem
        clean = []
        for sym in data.get("symbols", []) or []:
            if not isinstance(sym, dict) or not sym.get("name"):
                continue
            clean.append({k: sym[k] for k in SYMBOL_FIELDS if sym.get(k) not in (None, "", [], {})})
        result[c_id] = clean
    return result


def resolve_symbol_calls(symbols_by_file: dict[str, list[dict]]) -> list[dict]:
    """
    Turns each symbol's `calls` into file -> file `calls` edges when the name points at exactly one
    symbol in another file. Resolved names are recorded on the symbol as `call_targets`.
    Tried in order: the exact symbol name (`Class.method`, `func`); `module.rest` where `module` is a
    file's stem; the last segment, matched only against top-level symbols.
    """
    by_name: dict[str, set[str]] = {}
    top_level: dict[str, set[str]] = {}
    by_stem: dict[str, set[str]] = {}
    names_in_file: dict[str, set[str]] = {}
    for file_id, syms in symbols_by_file.items():
        stem = file_id.rsplit("/", 1)[-1]
        if stem:
            by_stem.setdefault(stem, set()).add(file_id)
        names_in_file[file_id] = {s["name"] for s in syms}
        for s in syms:
            by_name.setdefault(s["name"], set()).add(file_id)
            if not s.get("parent"):
                top_level.setdefault(s["name"], set()).add(file_id)

    def resolve(call: str, own: str) -> Optional[str]:
        call = call.strip().split("(")[0]
        if not call or call.startswith(("self.", "cls.", "super")):
            return None
        hits = by_name.get(call, set())
        if own in hits:
            return None
        if len(hits) == 1:
            return next(iter(hits))
        if "." in call:
            # Fully dotted path: ai.cli.base.add_actions -> file ai/cli/base, symbol add_actions.
            parts = call.split(".")
            for i in range(len(parts) - 1, 0, -1):
                file_id = canonical_key("/".join(parts[:i]))
                rest = ".".join(parts[i:])
                if file_id != own and rest in names_in_file.get(file_id, set()):
                    return file_id
            head, rest = call.split(".", 1)
            in_module = {f for f in by_stem.get(head, set()) if f != own and rest in names_in_file.get(f, set())}
            if len(in_module) == 1:
                return next(iter(in_module))
            last = call.rsplit(".", 1)[-1]
            hits = top_level.get(last, set())
            if own not in hits and len(hits) == 1:
                return next(iter(hits))
        return None

    edges: dict[tuple[str, str], dict] = {}
    for file_id, syms in symbols_by_file.items():
        for s in syms:
            targets = {}
            for call in s.get("calls", []):
                if not isinstance(call, str):
                    continue
                target = resolve(call, file_id)
                if target:
                    targets[call] = target
                    edges.setdefault((file_id, target), {"source": file_id, "target": target, "relation": "calls"})
            if targets:
                s["call_targets"] = targets
    return list(edges.values())


def load_graph_data(knowledge_dir: str, docs_dir: str = None, root_paths: list[str] = None,
                    symbols_dir: str = None) -> dict:
    # Configura dinamicamente os root paths no início da extração
    configure_root_prefixes(root_paths)

    base_k_path, base_d_path, base_s_path = resolve_input_dirs(knowledge_dir, docs_dir, symbols_dir)

    if not base_k_path.exists():
        print(f"{RED}[!] Diretório '{base_k_path}' não encontrado.{NC}")
        return {"nodes": [], "links": []}

    nodes_map = {}
    edges_list = []
    alias_lookup = {}

    json_files = _json_files(base_k_path)
    print(f"\n{CYAN}=== A PROCESSAR E CANONICALIZAR O GRAFO ==={NC}")
    print(f"[*] Knowledge: {base_k_path} ({len(json_files)} ficheiros)")
    print(f"[*] Symbols:   {base_s_path or '-'}")
    print(f"[*] Docs:      {base_d_path or '-'}")

    symbols_by_file = load_symbols(base_s_path)

    skipped = 0
    for file_path in json_files:
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                data = json.load(f)

            comp = data.get("component") if isinstance(data, dict) else None
            if not isinstance(comp, dict):
                skipped += 1  # not a knowledge file (a doc index, package.json, ...)
                continue
            vec = data.get("vector_memory", {}) or {}
            # A few generated files nest these under vector_memory by mistake.
            metadata = data.get("metadata") or vec.get("metadata") or {}
            graph_edges = data.get("graph_edges") or vec.get("graph_edges") or []
            # Never fall back to the absolute path: it would turn /home/... into clusters.
            raw_path = comp.get("source_path") or "/" + file_path.relative_to(base_k_path).as_posix()
            # The root package's __init__ canonicalises to "": keep it as a node of its own.
            c_id = canonical_key(raw_path) or Path(raw_path.strip("/")).stem or file_path.stem
            comp_name = comp.get("name") or Path(c_id).name
            for ext in KNOWN_EXTENSIONS + (".ts", ".tsx", ".js"):
                if comp_name.endswith(ext) and len(comp_name) > len(ext):
                    comp_name = comp_name[: -len(ext)]
            doc_rel_path = comp.get("doc_path", "")

            alias_lookup[raw_path] = c_id
            alias_lookup[str(file_path)] = c_id
            alias_lookup[c_id.replace("/", ".")] = c_id

            raw_markdown = ""
            if base_d_path and doc_rel_path:
                raw_markdown = read_markdown(resolve_md_file(base_d_path, doc_rel_path, comp_name))

            node_hierarchy = extract_fs_hierarchy(c_id)
            symbols = symbols_by_file.get(c_id, [])

            if c_id not in nodes_map:
                nodes_map[c_id] = {
                    "id": c_id,
                    "name": comp_name or c_id.split("/")[-1],
                    "source_path": raw_path,
                    "group": comp.get("type", "module"),
                    "subsystem": node_hierarchy["subsystem"],
                    "subsystem_path": node_hierarchy["subsystem_path"],
                    "level_1": node_hierarchy["level_1"],
                    "level_2": node_hierarchy["level_2"],
                    "level_3": node_hierarchy["level_3"],
                    "semantic_summary": vec.get("semantic_summary", ""),
                    "raw_markdown": raw_markdown,
                    "environment_variables": metadata.get("environment_variables", []),
                    "external_dependencies": metadata.get("external_dependencies", []),
                    "has_side_effects": bool(metadata.get("has_side_effects", False)),
                    "symbols": symbols,
                    "symbol_count": len(symbols),
                }

            # --- PROCESSA E CRIA NÓS/ARESTAS PARA AS EXTERNAL DEPENDENCIES ---
            for ext_dep in metadata.get("external_dependencies", []):
                if not ext_dep:
                    continue
                # Prefixo para garantir que não colide com ficheiros do projeto
                ext_id = f"@external/{ext_dep}"

                if ext_id not in nodes_map:
                    nodes_map[ext_id] = {
                        "id": ext_id,
                        "name": ext_dep,
                        "group": "External/Dependency",
                        "subsystem": "EXTERNAL",
                        "subsystem_path": "EXTERNAL",
                        "level_1": "EXTERNAL",
                        "level_2": None,
                        "level_3": None,
                    }

                alias_lookup[ext_id] = ext_id
                edges_list.append({"src": raw_path, "tgt": ext_id, "rel": "depends_on"})

            for edge in graph_edges:
                src = edge.get("source")
                target = edge.get("target")
                rel = edge.get("relation")
                if src and target:
                    edges_list.append({"src": src, "tgt": target, "rel": rel})

        except Exception as e:
            print(f"{RED}[!] Erro ao processar {file_path.name}:{NC} {e}")

    call_edges = [e for e in resolve_symbol_calls(symbols_by_file)
                  if e["source"] in nodes_map and e["target"] in nodes_map]
    for e in call_edges:
        edges_list.append({"src": e["source"], "tgt": e["target"], "rel": "calls"})

    resolved_links = []
    edges_seen = set()
    for edge in edges_list:
        raw_src = edge["src"]
        raw_tgt = edge["tgt"]
        rel = edge["rel"]

        src_c = alias_lookup.get(raw_src) or canonical_key(raw_src)
        tgt_c = alias_lookup.get(raw_tgt) or canonical_key(raw_tgt)

        if tgt_c not in nodes_map:
            parts = tgt_c.split("/") if tgt_c else []
            if len(parts) > 1:
                parent_c = "/".join(parts[:-1])
                if parent_c in nodes_map:
                    tgt_c = parent_c

        if tgt_c not in nodes_map:
            tgt_name = tgt_c.split("/")[-1] if tgt_c else "External"
            nodes_map[tgt_c] = {
                "id": tgt_c,
                "name": tgt_name,
                "group": "External/Dependency",
                "subsystem": "EXTERNAL",
                "subsystem_path": "EXTERNAL",
                "level_1": "EXTERNAL",
                "level_2": None,
                "level_3": None,
            }

        if src_c and tgt_c and src_c != tgt_c:
            edge_key = (src_c, tgt_c, rel)
            if edge_key not in edges_seen:
                edges_seen.add(edge_key)
                resolved_links.append({"source": src_c, "target": tgt_c, "relation": rel})

    connected_ids = set()
    for link in resolved_links:
        connected_ids.add(link["source"])
        connected_ids.add(link["target"])

    all_nodes = list(nodes_map.values())
    connected_count = sum(1 for node in all_nodes if node["id"] in connected_ids)
    orphan_count = len(all_nodes) - connected_count
    symbol_total = sum(len(s) for s in symbols_by_file.values())

    print(f"\n{CYAN}--- ESTATÍSTICAS DE CONECTIVIDADE ---{NC}")
    print(f"Total de nós:           {len(all_nodes)}")
    print(f"{GREEN}Nós conectados:         {connected_count}{NC}")
    print(f"{YELLOW}Nós órfãos (isolados):   {orphan_count}{NC}")
    print(f"Arestas consolidadas:   {len(resolved_links)}")
    print(f"Símbolos:               {symbol_total}")
    print(f"Arestas 'calls':        {len(call_edges)}")
    if skipped:
        print(f"{YELLOW}Ignorados (sem 'component'): {skipped}{NC}")
    print(f"{CYAN}-------------------------------------{NC}\n")

    return {"nodes": all_nodes, "links": resolved_links}


def export_site_data(knowledge_dir: str, docs_dir: str, output_dir: str, root_paths: list[str] = None,
                     symbols_dir: str = None, view_config: dict = None) -> Path:
    """Writes data.json and config.json into `output_dir` (an existing viewer build), nothing else."""
    out_path = Path(output_dir).resolve()
    out_path.mkdir(parents=True, exist_ok=True)
    graph_data = load_graph_data(knowledge_dir, docs_dir, root_paths, symbols_dir)
    (out_path / "data.json").write_text(json.dumps(graph_data, ensure_ascii=False), encoding="utf-8")
    (out_path / "config.json").write_text(json.dumps(view_config or {}, indent=2), encoding="utf-8")
    print(f"{GREEN}[OK]{NC} Wrote {out_path / 'data.json'} and config.json")
    if not (out_path / "index.html").exists():
        print(f"{YELLOW}[!]{NC} No index.html in {out_path}: copy a viewer build there "
              f"(the repo's docs/ folder, or the output of -b).")
    return out_path


def build_production_bundle(knowledge_dir: str, docs_dir: str, output_dir: str, root_paths: list[str] = None,
                            skip_client_build: bool = False, symbols_dir: str = None, view_config: dict = None):
    from frontend import build_frontend, ensure_frontend

    out_path = Path(output_dir).resolve()

    print(f"\n{CYAN}=== BUILDING STATIC PRODUCTION BUNDLE ==={NC}")
    client_dist = ensure_frontend() if skip_client_build else build_frontend()
    if out_path == client_dist.resolve() or client_dist.resolve() in out_path.parents:
        print(f"{RED}[Error]{NC} Output directory cannot be inside the client build output ({client_dist}).")
        sys.exit(1)

    out_path.mkdir(parents=True, exist_ok=True)
    shutil.copytree(client_dist, out_path, dirs_exist_ok=True)
    print(f"{GREEN}[OK]{NC} Copied client from {client_dist}")

    graph_data = load_graph_data(knowledge_dir, docs_dir, root_paths, symbols_dir)
    json_dest = out_path / "data.json"
    with open(json_dest, "w", encoding="utf-8") as f:
        json.dump(graph_data, f, ensure_ascii=False)
    print(f"{GREEN}[OK]{NC} Wrote {json_dest}")

    config_dest = out_path / "config.json"
    config_dest.write_text(json.dumps(view_config or {}, indent=2), encoding="utf-8")
    print(f"{GREEN}[OK]{NC} Wrote {config_dest}")

    print(f"\n{GREEN}✔ Build finished: {out_path}{NC}")
