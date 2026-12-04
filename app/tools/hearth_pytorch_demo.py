"""Run a real deterministic CPU training smoke test on synthetic data.

No network, installed-model weights, or GPU is used. Use a new explicit inbox
and output directory so that proof runs do not enter the user's normal archive.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from uuid import uuid4

from hearth_pytorch_reporter import Reporter


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inbox", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()

    import torch

    torch.manual_seed(22)
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    device = torch.device("cpu")
    run_id = "pytorch-demo-" + uuid4().hex[:12]
    reporter = Reporter(run_id, title="PyTorch CPU linear regression", inbox=args.inbox.resolve())
    emitted: list[bool] = []
    step = 0
    try:
        x = torch.linspace(-1, 1, 64, device=device).reshape(-1, 1)
        y = 2.5 * x - 0.4
        model = torch.nn.Linear(1, 1, device=device)
        optimizer = torch.optim.SGD(model.parameters(), lr=0.45)
        criterion = torch.nn.MSELoss()
        initial_loss = float(criterion(model(x), y).detach())
        emitted.append(reporter.emit("started", step=0, loss=initial_loss,
                                     summary="Synthetic linear regression on CPU."))
        for step in range(1, 25):
            optimizer.zero_grad()
            loss = criterion(model(x), y)
            loss.backward()
            optimizer.step()
            if step in (8, 16):
                latest = float(criterion(model(x), y).detach())
                emitted.append(reporter.emit("progress", step=step, loss=latest))
        final_loss = float(criterion(model(x), y).detach())
        if not final_loss < initial_loss / 100:
            raise RuntimeError("Smoke-test loss failed to improve")
        output = args.output.resolve()
        output.mkdir(parents=True, exist_ok=True)
        path = output / f"{run_id}.pt"
        torch.save({"model_state_dict": model.state_dict(), "step": step, "loss": final_loss}, path)
        emitted.append(reporter.emit("completed", step=step, loss=final_loss, checkpoint=path,
                                     summary="Synthetic training finished on CPU; checkpoint saved locally."))
        print(json.dumps({
            "run_id": run_id, "torch_version": torch.__version__, "device": device.type,
            "steps": step, "initial_loss": initial_loss, "final_loss": final_loss,
            "checkpoint": str(path), "checkpoint_bytes": path.stat().st_size,
            "inbox": str(args.inbox.resolve()), "published": sum(emitted),
        }, ensure_ascii=True))
        return 0 if all(emitted) else 2
    except Exception:
        reporter.emit("failed", step=step, summary="CPU smoke test stopped before completion.")
        raise


if __name__ == "__main__":
    raise SystemExit(main())
