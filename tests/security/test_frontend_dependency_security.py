"""Pin the frontend packages outside their published vulnerable ranges."""

import json
from pathlib import Path


def _version_at_least(version: str, minimum: str) -> bool:
    return tuple(map(int, version.split(".")[:3])) >= tuple(map(int, minimum.split(".")[:3]))


def test_frontend_lockfile_uses_patched_dependencies():
    root = Path(__file__).resolve().parents[2]
    lockfile = json.loads((root / "web" / "package-lock.json").read_text(encoding="utf-8"))
    packages = lockfile["packages"]

    floors = {
        "cross-spawn": "7.1.2",
        "dompurify": "3.5.1",
        "es-toolkit": "1.53.1",
        "glob": "14.0.6",
        "i18next": "26.3.4",
        "katex": "0.18.2",
        "mermaid": "12.2.0",
        "next": "16.4.5",
        "parse5": "8.1.1",
        "postcss-selector-parser": "7.1.8",
        "unzipper": "0.12.5",
    }
    for name in ("dompurify", "katex", "mermaid", "next", "i18next"):
        assert f"node_modules/{name}" in packages

    # Check nested copies too. Some packages still require the old major lines.
    for path, package in packages.items():
        if not path:
            continue
        name = path.rsplit("node_modules/", 1)[-1]
        version = package["version"]
        minimum = floors.get(name)
        if name == "semver":
            minimum = "6.3.2" if version.startswith("6.") else "7.8.6"
        elif name == "minimatch" and _version_at_least(version, "7.4.0"):
            minimum = "11.0.8"
        if minimum:
            assert _version_at_least(version, minimum), (path, version, minimum)


def test_iframe_math_runtime_uses_patched_katex_release():
    root = Path(__file__).resolve().parents[2]
    iframe_html = (root / "web" / "lib" / "iframe-html.ts").read_text(encoding="utf-8")

    assert "katex@0.18.2" in iframe_html
    assert "katex@0.16.9" not in iframe_html
