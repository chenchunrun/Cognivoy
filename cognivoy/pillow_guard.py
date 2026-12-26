"""Process-local import guard for Pillow CVE-2026-137940."""

import sys


def block_imagemath() -> None:
    """Call before accepting work in a dedicated Cognivoy process.

    A None entry in sys.modules rejects imports, including dynamic imports.
    Never unload an existing module: other code may still hold references.
    """
    pillow = sys.modules.get("PIL")
    for name in ("PIL.ImageMath", "PIL._imagingmath"):
        # A from-import can also resolve an attribute cached on the package.
        if sys.modules.setdefault(name, None) is not None or (
            pillow is not None and name.rpartition(".")[2] in vars(pillow)
        ):
            raise RuntimeError(
                f"{name} was loaded before the CVE-2026-137940 guard. "
                "Start Cognivoy in a fresh process without ImageMath."
            )
