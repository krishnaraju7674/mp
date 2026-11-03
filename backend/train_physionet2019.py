import argparse
import json
import os
import sys

from physionet2019_pipeline import DatasetPipelineError, PhysioNet2019Trainer, dataset_status


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Train and evaluate the PhysioNet Challenge 2019 baseline from local .psv files."
    )
    parser.add_argument(
        "--data-dir",
        default=os.getenv("PHYSIONET_2019_DATA_DIR"),
        help="Directory containing extracted patient .psv files (or set PHYSIONET_2019_DATA_DIR).",
    )
    parser.add_argument(
        "--model-dir",
        default=os.getenv("SEPSIS_MODEL_DIR"),
        help="Versioned artifact directory (or set SEPSIS_MODEL_DIR).",
    )
    parser.add_argument("--model-path", default=None, help="Optional explicit artifact destination.")
    parser.add_argument("--seed", type=int, default=42, help="Reproducible split/model random seed.")
    args = parser.parse_args()

    try:
        status = dataset_status(args.data_dir)
        if not status["available"]:
            raise DatasetPipelineError(status["message"])
        result = PhysioNet2019Trainer(
            data_dir=args.data_dir,
            model_dir=args.model_dir,
            model_path=args.model_path,
            random_seed=args.seed,
        ).train()
    except DatasetPipelineError as exc:
        print(json.dumps({"status": "failed", "error": str(exc)}, indent=2), file=sys.stderr)
        return 2

    print(json.dumps({"status": "completed", **result}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
