import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

SRC_DIR = Path(__file__).resolve().parents[1] / "server"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from config_file import config_template, default_style, find_project_config, load_view_config, write_config_template
from graph_loader import canonical_key, extract_fs_hierarchy, load_graph_data, resolve_input_dirs
from main import resolve_cli_path


class GraphLoaderTests(unittest.TestCase):
    def test_canonical_key_strips_known_roots_and_extensions(self):
        self.assertEqual(canonical_key("src/agent/tools/bridge.py"), "agent/tools/bridge")
        self.assertEqual(canonical_key(".KnowledgeGraph/agent/tools.json"), "agent/tools")

    def test_extract_fs_hierarchy_uses_top_level_grouping(self):
        data = extract_fs_hierarchy("agent/tools/bridge")
        self.assertEqual(data["level_1"], "AGENT")
        self.assertIsNone(data["level_2"])
        self.assertIsNone(data["level_3"])

    def test_resolve_cli_path_uses_current_directory_for_empty_value(self):
        self.assertEqual(resolve_cli_path(""), str(Path.cwd()))
        self.assertEqual(resolve_cli_path("docs"), "docs")
        self.assertIsNone(resolve_cli_path(None))



def _write(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(data if isinstance(data, str) else json.dumps(data), encoding="utf-8")


def _knowledge(source: str, edges=None, nested=False, side_effects=False) -> dict:
    data = {
        "component": {"name": source.rsplit("/", 1)[-1], "source_path": source, "type": "module",
                      "doc_path": source.replace(".py", ".json")},
        "vector_memory": {"semantic_summary": f"summary of {source}"},
    }
    edges = [{"source": source, "target": t, "relation": "imports"} for t in (edges or [])]
    meta = {"environment_variables": [], "external_dependencies": [], "has_side_effects": side_effects}
    if nested:  # some generated files put these under vector_memory
        data["vector_memory"].update({"graph_edges": edges, "metadata": meta})
    else:
        data.update({"graph_edges": edges, "metadata": meta})
    return data


class NewFormatTests(unittest.TestCase):
    """The JARVIS layout: <root>/knowledge, <root>/symbols, <root>/docs (+ .state.json, ignored)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = self.root = Path(self.tmp.name)
        _write(root / "knowledge/__init__.json", _knowledge("/__init__.py"))
        _write(root / "knowledge/ai/a.json", _knowledge("/ai/a.py", ["/ai/b.py"], side_effects=True))
        _write(root / "knowledge/ai/b.json", _knowledge("/ai/b.py", nested=True, edges=["/ai/c.py"]))
        _write(root / "knowledge/ai/c.json", _knowledge("/ai/c.py"))
        _write(root / "knowledge/.state.json", {"files": {}})
        _write(root / "symbols/ai/a.json", {"source_path": "/ai/a.py", "symbols": [
            {"id": "ai/a.py#run", "label": "Function", "name": "run", "parent": "", "signature": "def run():",
             "description": "Runs.", "params": {}, "returns": "", "raises": [], "side_effects": "",
             "calls": ["helper", "self._x", "c.Thing.go", "unknown"], "docstring_drift": ""}]})
        _write(root / "symbols/ai/c.json", {"source_path": "/ai/c.py", "symbols": [
            {"name": "helper", "label": "Function"},
            {"name": "Thing", "label": "Class"},
            {"name": "Thing.go", "label": "Method", "parent": "Thing"}]})
        _write(root / "docs/ai/a.md", "# A (`src/ai/a.py`)\n\nLead.\n")
        with contextlib.redirect_stdout(io.StringIO()):
            self.data = load_graph_data(str(root))
        self.nodes = {n["id"]: n for n in self.data["nodes"]}

    def tearDown(self):
        self.tmp.cleanup()

    def test_resolve_input_dirs_accepts_root_or_knowledge_folder(self):
        for given in (self.root, self.root / "knowledge"):
            k, d, s = resolve_input_dirs(str(given))
            self.assertEqual((k, d, s), (self.root / "knowledge", self.root / "docs", self.root / "symbols"))

    def test_resolve_input_dirs_finds_jarvis_output_from_project_or_parent(self):
        project = Path(self.tmp.name) / "project"
        jarvis = project / ".agents" / "knowledge"
        for sub in ("knowledge", "docs", "symbols"):
            (jarvis / sub).mkdir(parents=True)
        expected = (jarvis / "knowledge", jarvis / "docs", jarvis / "symbols")
        for given in (project, project / ".agents", jarvis, jarvis / "knowledge"):
            self.assertEqual(resolve_input_dirs(str(given)), expected, given)

    def test_docs_and_symbols_flags_accept_the_jarvis_output_folder(self):
        k, d, s = resolve_input_dirs(str(self.root), str(self.root), str(self.root))
        self.assertEqual((d, s), (self.root / "docs", self.root / "symbols"))

    def test_root_paths_ignore_leading_dot_slash(self):
        from graph_loader import configure_root_prefixes
        try:
            self.assertIn("src/ai", configure_root_prefixes(["./src/ai/"]))
        finally:
            configure_root_prefixes([])

    def test_non_knowledge_json_never_becomes_an_absolute_path_node(self):
        _write(self.root / "knowledge/package.json", {"name": "x", "version": "1.0.0"})
        with contextlib.redirect_stdout(io.StringIO()):
            data = load_graph_data(str(self.root))
        ids = {n["id"] for n in data["nodes"]}
        self.assertEqual(ids, set(self.nodes))
        self.assertFalse([i for i in ids if self.tmp.name.strip("/") in i])

    def test_nodes_carry_symbols_docs_and_flags(self):
        a = self.nodes["ai/a"]
        self.assertEqual(a["symbol_count"], 1)
        self.assertEqual(a["symbols"][0]["name"], "run")
        self.assertNotIn("returns", a["symbols"][0])  # empty fields dropped
        self.assertTrue(a["raw_markdown"].startswith("# A"))
        self.assertTrue(a["has_side_effects"])
        self.assertIn("__init__", self.nodes)  # root package keeps a non-empty id

    def test_edges_include_nested_ones_and_resolved_calls(self):
        links = {(l["source"], l["target"], l["relation"]) for l in self.data["links"]}
        self.assertIn(("ai/a", "ai/b", "imports"), links)
        self.assertIn(("ai/b", "ai/c", "imports"), links)  # from vector_memory.graph_edges
        self.assertIn(("ai/a", "ai/c", "calls"), links)
        self.assertEqual(self.nodes["ai/a"]["symbols"][0]["call_targets"], {"helper": "ai/c", "c.Thing.go": "ai/c"})


class ViewConfigTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def load(self, content, strict=True):
        path = self.dir / "cfg.json"
        path.write_text(content, encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            return load_view_config(str(path), strict=strict)

    def test_example_file_matches_the_viewer_defaults(self):
        example = Path(__file__).resolve().parents[1] / "graph-config.example.json"
        self.assertEqual(json.loads(example.read_text(encoding="utf-8")), config_template(),
                         "graph-config.example.json is stale: regenerate it with "
                         "./run.sh --init-config graph-config.example.json --force")
        # notes ($...) are dropped, everything else is exactly the defaults
        self.assertEqual(self.load(example.read_text(encoding="utf-8")), default_style())

    def test_template_covers_every_setting_with_a_note(self):
        template = config_template()
        for key, value in default_style().items():
            self.assertIn(key, template)
            if isinstance(value, dict):
                self.assertIn("$comment", template[key], key)

    def test_init_config_does_not_overwrite_without_force(self):
        target = self.dir / "graph-config.json"
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertTrue(write_config_template(target))
            target.write_text("{}", encoding="utf-8")
            self.assertFalse(write_config_template(target))
            self.assertEqual(target.read_text(encoding="utf-8"), "{}")
            self.assertTrue(write_config_template(target, force=True))
        self.assertIn("nodeColors", json.loads(target.read_text(encoding="utf-8")))

    def test_project_config_is_found_in_the_first_folder_that_has_one(self):
        a, b = self.dir / "a", self.dir / "b"
        a.mkdir(); b.mkdir()
        self.assertIsNone(find_project_config(a, b))
        (b / "graph-config.json").write_text("{}", encoding="utf-8")
        self.assertEqual(find_project_config(a, b), b / "graph-config.json")
        (a / "graph-config.json").write_text("{}", encoding="utf-8")
        self.assertEqual(find_project_config(a, b), a / "graph-config.json")

    def test_no_path_means_no_config(self):
        self.assertEqual(load_view_config(None), {})

    def test_broken_file_exits_at_startup_but_not_per_request(self):
        with self.assertRaises(SystemExit):
            self.load("{ nope")
        self.assertEqual(self.load("{ nope", strict=False), {})
        self.assertEqual(self.load("[1, 2]", strict=False), {})


if __name__ == "__main__":
    unittest.main()
