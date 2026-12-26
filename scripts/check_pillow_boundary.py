"""Block direct use of Pillow's ImageMath modules pending a fix for CVE-2026-137940."""

import ast
from collections.abc import Iterator
from pathlib import Path

_BLOCKED = {"ImageMath", "_imagingmath"}
_MODULES = {f"PIL.{name}" for name in _BLOCKED}


def _uses_imagemath(node: ast.AST) -> bool:
    if isinstance(node, ast.Import):
        return any(alias.name in _MODULES for alias in node.names)
    if isinstance(node, ast.ImportFrom):
        return node.module in _MODULES or (
            node.module == "PIL" and any(alias.name in _BLOCKED | {"*"} for alias in node.names)
        )
    if isinstance(node, ast.Attribute):
        return node.attr in _BLOCKED
    # Literal plugin targets and dynamic imports, including getattr(PIL, "ImageMath").
    if isinstance(node, ast.Call):
        args = [*node.args, *(kw.value for kw in node.keywords)]
        return any(
            isinstance(arg, ast.Constant) and arg.value in _MODULES | _BLOCKED for arg in args
        )
    return False


def find_violations(package: Path) -> Iterator[tuple[Path, int]]:
    for path in package.rglob("*.py"):
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        for node in ast.walk(tree):
            if _uses_imagemath(node):
                yield path, node.lineno


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    failed = False
    for package in ("cognivoy", "cognivoy_cli"):
        for path, line in find_violations(root / package):
            print(f"{path.relative_to(root)}:{line}: Pillow ImageMath requires a security review")
            failed = True
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
