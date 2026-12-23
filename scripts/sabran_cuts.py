"""Film frames are zero based, local to each camera. The last column picks proofs."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("SABRAN_FILM", ROOT.parent / "sabran-cinema"))
CUTS = [
    ("Sounding the shallows", 28, [11, 23]),
    ("The last sexton", 32, [19]),
    ("The clay mask", 24, [18]),
    ("Restless Ground", 22, [6, 16]),
    ("The answer", 56, [13, 43]),
    ("Wake the Village", 36, [1, 30]),
    ("Marked for Earth", 20, [16]),
    ("The toll", 22, [15]),
    ("The rush", 22, [12]),
    ("Hollow Step", 36, [10, 31]),
    ("Open the Barrow", 34, [19, 30]),
    ("Six Mourners", 40, [4, 30]),
    ("The village walks", 53, [14, 40]),
    ("Sabran", 36, [19]),
]
FPS = 24
