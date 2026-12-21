"""Export canonical OpenAPI schema to packages/contractts/openapi.json and detect drift."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "services" / "api"))

OUT_PATH = ROOT / "packages" / "contractts" / "openapi.json"


def main() -> int:
    write_mode = "--write" in sys.argv
    from app.main import app

    schema = app.openapi()
    rendered = json.dumps(schema, indent=2, sort_keys=True) + "\n"

    if write_mode or not OUT_PATH.exists():
        OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
        OUT_PATH.write_text(rendered, encoding="utf-8")
        print(f"OPENAPI_WRITTEN={OUT_PATH} paths={len(schema.get('paths', {}))}")
        return 0

    existing = OUT_PATH.read_text(encoding="utf-8")
    if existing != rendered:
        print(f"OPENAPI_DRIFT_DETECTED: run with --write to update {OUT_PATH}")
        return 1
    print(f"OPENAPI_CLEAN paths={len(schema.get('paths', {}))}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
