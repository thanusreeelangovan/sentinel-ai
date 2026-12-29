"""Compare rules-only and rules-plus-Isolation-Forest on labelled synthetic scenarios.

From the backend directory:
    python -m scripts.evaluate_ml
"""

from __future__ import annotations

import json

from app.ml.benchmark import run_synthetic_benchmark


if __name__ == "__main__":
    print(json.dumps(run_synthetic_benchmark(), indent=2))
