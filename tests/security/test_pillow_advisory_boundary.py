"""Regression checks for the Pillow ImageMath advisory guard."""

from pathlib import Path
import runpy

import pytest

# tests/scripts is also a package during full pytest collection.
_guard = runpy.run_path(
    str(Path(__file__).resolve().parents[2] / "scripts/check_pillow_boundary.py")
)
find_violations = _guard["find_violations"]


def test_product_avoids_imagemath():
    assert _guard["main"]() == 0


@pytest.mark.parametrize(
    "source",
    [
        "import PIL.ImageMath as math",
        "from PIL import ImageMath as ops",
        "from PIL._imagingmath import operation",
        "from PIL import *",
        "import PIL as p\np.ImageMath.lambda_eval",
        "importlib.import_module('PIL.ImageMath')",
        "__import__('PIL._imagingmath')",
        "getattr(pil, 'ImageMath')",
    ],
)
def test_rejects_imagemath_access(tmp_path, source):
    path = tmp_path / "feature" / "image.py"
    path.parent.mkdir()
    path.write_text(source, encoding="utf-8")
    assert list(find_violations(tmp_path)) == [(path, source.count("\n") + 1)]


def test_permits_regular_image_operations(tmp_path):
    (tmp_path / "image.py").write_text(
        "from PIL import Image\nImage.open('cover.png')", encoding="utf-8"
    )
    assert not list(find_violations(tmp_path))
