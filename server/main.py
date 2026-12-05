#!/usr/bin/env python3
import argparse
import os
import sys
from pathlib import Path
from typing import Optional

SRC_DIR = Path(__file__).resolve().parent
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from config_file import CONFIG_FILENAME, find_project_config, load_view_config, write_config_template
from graph_loader import build_production_bundle, export_site_data, resolve_input_dirs
from server import run_server


def resolve_cli_path(path_val: Optional[str]) -> Optional[str]:
    if path_val is None:
        return None
    if path_val == "":
        return str(Path.cwd())
    return path_val


def port_number(value: str) -> int:
    try:
        port = int(value)
    except ValueError:
        raise argparse.ArgumentTypeError(f"not a number: {value}")
    if not 1 <= port <= 65535:
        raise argparse.ArgumentTypeError(f"must be between 1 and 65535, got {port}")
    return port


def warn_ignored_flags(args) -> None:
    """Flags that only apply to another mode are dropped: say so instead of ignoring them silently."""
    if args.force and not args.init_config:
        print("[Warn] --force only applies to --init-config: ignored.")
    if args.export_dir and args.build_dir:
        print("[Warn] -b and --export together: only --export runs (no client build).")
    if args.skip_client_build and (not args.build_dir or args.export_dir):
        print("[Warn] --skip-client-build only applies to -b: ignored.")
    if args.rebuild_client and (args.build_dir or args.export_dir):
        print("[Warn] --rebuild-client only applies to server mode: ignored (use -b without --skip-client-build).")


def parse_arguments():
    parser = argparse.ArgumentParser(
        prog="python main.py",
        description="KNOWLEDGE GRAPH VISUALIZER HELP",
        epilog=(
            "How to use it:\n"
            "  1) Point -k at the folder JARVIS wrote (it holds knowledge/, symbols/ and docs/).\n"
            "  2) docs/ and symbols/ next to knowledge/ are used by default when they exist (none otherwise);\n"
            "     -d and -s override where they are read from.\n"
            "  3) Start the local viewer with -p or just use the default port 8080.\n"
            "  4) Use -b to build the client (npm run build) and a static bundle instead of starting the server.\n"
            "  5) Use -r to specify root paths to strip for cleaner hierarchies (e.g. src/ai).\n\n"
            "Examples:\n"
            "  python main.py -k ~/Ai-dev/knowledge/my-project\n"
            "  python main.py -k ~/Ai-dev/knowledge/my-project -p 9000\n"
            "  python main.py -k ~/Ai-dev/knowledge/my-project -b ./dist -r src/ai\n"
            "  python main.py -k ./knowledge -d ./docs -s ./symbols\n"
            "  python main.py -k ~/Ai-dev/knowledge/my-project -c graph-config.json"
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
        add_help=True,
    )
    parser.add_argument(
        "-k",
        "--knowledge",
        default=".",
        dest="knowledge_dir",
        help="The JARVIS knowledge output (with knowledge/, symbols/, docs/) or its knowledge/ folder. "
        "Default: the current directory.",
    )
    parser.add_argument(
        "-d",
        "--docs",
        default=None,
        dest="docs_dir",
        help="Markdown docs folder. Default: docs/ next to knowledge/ (as JARVIS writes it) if it exists, "
        "otherwise none.",
    )
    parser.add_argument(
        "-s",
        "--symbols",
        default=None,
        dest="symbols_dir",
        help="Symbols folder. Default: symbols/ next to knowledge/ (as JARVIS writes it) if it exists, "
        "otherwise none.",
    )
    parser.add_argument(
        "-c",
        "--config",
        default=None,
        dest="config_path",
        help=f"JSON file with viewer settings (colors, sizes, labels, layout...) used as the defaults. "
        f"Without it, a {CONFIG_FILENAME} in the current folder or in the knowledge folder is used.",
    )
    parser.add_argument(
        "--init-config",
        dest="init_config",
        nargs="?",
        const=CONFIG_FILENAME,
        default=None,
        metavar="FILE",
        help=f"Write a config file with every setting and its default (default: ./{CONFIG_FILENAME}) and exit.",
    )
    parser.add_argument(
        "--force",
        dest="force",
        action="store_true",
        help="With --init-config: overwrite an existing file.",
    )
    parser.add_argument(
        "-p",
        "--port",
        dest="port",
        type=port_number,
        default=8080,
        help="Port for the local web viewer. Default: 8080.",
    )
    parser.add_argument(
        "-b",
        "--build",
        dest="build_dir",
        nargs="?",
        const="./dist/site",
        default=None,
        help="Build a static bundle (client + data.json) into this directory instead of starting the server. "
        "Default when the flag has no value: ./dist/site.",
    )
    parser.add_argument(
        "--export",
        dest="export_dir",
        default=None,
        metavar="DIR",
        help="Only write data.json and config.json into DIR, for a viewer that is already built there "
        "(e.g. a copy of the repo's docs/ folder). Needs no npm.",
    )
    parser.add_argument(
        "--skip-client-build",
        dest="skip_client_build",
        action="store_true",
        help="With -b: reuse the existing client build instead of running npm run build.",
    )
    parser.add_argument(
        "--rebuild-client",
        dest="rebuild_client",
        action="store_true",
        help="Server mode: run npm run build before serving (otherwise only when no build exists).",
    )
    parser.add_argument(
        "-r",
        "--root",
        dest="root_paths",
        nargs="*",
        default=[],
        help="Optional root paths to strip for canonical grouping (e.g. src/ai app).",
    )
    return parser.parse_args()


def main():
    args = parse_arguments()

    if args.init_config:
        return 0 if write_config_template(Path(args.init_config).resolve(), force=args.force) else 1
    abs_knowledge_dir = os.path.abspath(args.knowledge_dir)
    abs_build_dir = os.path.abspath(args.build_dir) if args.build_dir else None
    print(f"[Info] Knowledge directory: {abs_knowledge_dir}")
    if abs_build_dir:
        print(f"[Info] Build directory: {abs_build_dir}")

    if not os.path.exists(abs_knowledge_dir):
        print(f"[Error] Directory does not exist: {abs_knowledge_dir}")
        sys.exit(1)
    if not os.path.isdir(abs_knowledge_dir):
        print(f"[Error] -k must be a folder, not a file: {abs_knowledge_dir}")
        sys.exit(1)
    warn_ignored_flags(args)

    # -d / -s win; otherwise JARVIS's sibling docs/ and symbols/ are used when they exist, else none.
    _, docs_path, symbols_path = resolve_input_dirs(
        abs_knowledge_dir,
        os.path.abspath(args.docs_dir) if args.docs_dir else None,
        os.path.abspath(args.symbols_dir) if args.symbols_dir else None,
        warn=True,
    )
    abs_docs_dir = str(docs_path) if docs_path else None
    abs_symbols_dir = str(symbols_path) if symbols_path else None
    for label, explicit, resolved in (("Docs", args.docs_dir, abs_docs_dir),
                                      ("Symbols", args.symbols_dir, abs_symbols_dir)):
        if not resolved:
            print(f"[Info] {label} directory: none (no {label.lower()}/ next to knowledge/)")
        elif explicit and not os.path.isdir(resolved):
            print(f"[Warn] {label} directory does not exist: {resolved}")
        else:
            print(f"[Info] {label} directory: {resolved}{'' if explicit else ' (default)'}")

    if args.config_path:
        abs_config = os.path.abspath(args.config_path)
    else:
        knowledge_root = resolve_input_dirs(abs_knowledge_dir)[0].parent
        found = find_project_config(Path.cwd(), knowledge_root)
        abs_config = str(found) if found else None
    view_config = load_view_config(abs_config)  # fails fast on a missing or broken file

    if args.export_dir:
        export_site_data(abs_knowledge_dir, abs_docs_dir, os.path.abspath(args.export_dir), args.root_paths,
                         symbols_dir=abs_symbols_dir, view_config=view_config)
        return 0

    if args.build_dir:
        build_production_bundle(abs_knowledge_dir, abs_docs_dir, abs_build_dir, args.root_paths,
                                skip_client_build=args.skip_client_build, symbols_dir=abs_symbols_dir,
                                view_config=view_config)
        return 0

    run_server(abs_knowledge_dir, abs_docs_dir, args.port, args.root_paths, rebuild_client=args.rebuild_client,
               symbols_dir=abs_symbols_dir, config_path=abs_config)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())