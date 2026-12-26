"""Run in fresh processes so tests never change the runner's Pillow imports."""

import os
from pathlib import Path
import subprocess
import sys
import textwrap

import pytest


def _in_app(tmp_path, source):
    subprocess.run(
        [sys.executable, "-c", textwrap.dedent(source)],
        cwd=Path(__file__).resolve().parents[2],
        env={**os.environ, "COGNIVOY_HOME": str(tmp_path)},
        check=True,
        timeout=45,
    )


@pytest.mark.parametrize("entry", ["api", "cli"])
def test_managed_entry_blocks_dynamic_imports_and_allows_images(tmp_path, entry):
    _in_app(
        tmp_path,
        f"""
        import importlib
        import io

        if {entry!r} == "api":
            import cognivoy.api.main
        else:
            from cognivoy_cli import main
            main.app = lambda: None
            main.main()

        from cognivoy.pillow_guard import block_imagemath
        from PIL import Image
        for part in ("ImageMath", "_imagingmath"):
            try:
                importlib.import_module("PIL." + part)
            except ModuleNotFoundError as error:
                assert error.name == "PIL." + part
            else:
                raise AssertionError(part + " was importable")
        try:
            from PIL import ImageMath
        except ImportError:
            pass
        else:
            raise AssertionError("from-import was not blocked")

        block_imagemath()  # Repeated activation must be safe.
        buf = io.BytesIO()
        Image.new("RGB", (4, 4), "red").save(buf, "PNG")
        with Image.open(buf) as image:
            assert image.getpixel((0, 0)) == (255, 0, 0)
        """,
    )


@pytest.mark.parametrize("drop_cache", [True, False])
def test_sdk_can_opt_in_and_preloaded_modules_fail_closed(tmp_path, drop_cache):
    _in_app(
        tmp_path,
        f"""
        import sys
        from cognivoy.pillow_guard import block_imagemath
        from PIL import ImageMath

        # A cached attribute can still satisfy "from PIL import ImageMath".
        if {drop_cache!r}:
            for name in ("PIL.ImageMath", "PIL._imagingmath"):
                sys.modules.pop(name, None)
        try:
            block_imagemath()
        except RuntimeError as error:
            assert "CVE-2026-137940" in str(error)
        else:
            raise AssertionError("guard accepted a preloaded module")
        """,
    )


@pytest.mark.asyncio
@pytest.mark.parametrize("module", ["PIL.ImageMath", "PIL._imagingmath"])
async def test_spawned_worker_blocks_imagemath_before_resolving_target(module):
    from cognivoy.services.process_isolation import run_in_killable_process

    with pytest.raises(RuntimeError, match="ModuleNotFoundError: .*None in sys.modules"):
        await run_in_killable_process(
            module="importlib", qualname="import_module", args=(module,), timeout_seconds=15
        )
