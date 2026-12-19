"""Rebuild aggregate tables and draw the paper's arrival, loss and noise curves."""

import argparse
import json
from pathlib import Path

METHODS = {
    "batch": "Batch",
    "subset": "Subset",
    "canvas": "Ours",
    "flat": "Flat",
    "linattn": "LinAttn",
}
CONDITIONS = {"full": "Full", "loss30": "30% loss", "loss40": "40% loss", "loss50": "50% loss"}
PATTERNS = {
    "scattered": "Scattered",
    "contiguous": "Contiguous",
    "even_slots": "Even slots",
    "one_per_node": "One per node",
    "loss50": "50% loss",
    "full": "Full",
}


def tables(main, ood):
    lines = [
        "Table 1   PSNR (dB) and full-arrival PAT LPIPS",
        " " * 18 + "".join(f"{name:>10}" for name in METHODS.values()),
    ]
    for domain in ("fwi", "pat"):
        for key, label in (
            CONDITIONS | ({"lpips": "LPIPS"} if domain == "pat" else {})
        ).items():
            decimals = 4 if key == "lpips" else 2
            lines.append(
                f"{domain.upper()}  {label:13}"
                + "".join(f"{main[domain][m][key]:10.{decimals}f}" for m in METHODS)
            )
    lines += [
        "",
        "Table 2   PAT PSNR (dB)",
        " " * 17 + "    Subset training   Augmented training",
        " " * 17 + "      Ours      Attn      Ours      Attn",
    ]
    for key, label in PATTERNS.items():
        lines.append(
            f"{label:17}"
            + "".join(
                f"{ood[f][m][key]:10.2f}"
                for f in ("subset", "augmented")
                for m in ("canvas", "subset")
            )
        )
    return "\n".join(lines) + "\n"


def plot(curves, path):
    import matplotlib as mpl

    mpl.use("Agg")
    import matplotlib.pyplot as plt

    mpl.rcParams.update(
        {
            "font.size": 8.5,
            "pdf.fonttype": 42,
            "axes.spines.top": False,
            "axes.spines.right": False,
            "axes.spines.left": False,
            "axes.edgecolor": "#bac9d6",
            "axes.titlelocation": "left",
            "axes.titleweight": "bold",
            "axes.titlesize": 10,
            "text.color": "#172e44",
            "axes.labelcolor": "#172e44",
            "xtick.color": "#334957",
            "ytick.color": "#334957",
        }
    )
    fig, axes = plt.subplots(2, 2, figsize=(7, 4.9))
    fig.subplots_adjust(
        left=0.095, right=0.975, top=0.845, bottom=0.11, wspace=0.26, hspace=0.66
    )
    specs = [
        ("fwi", "arrival", "FWI   /   Arrival", "Latent dimensions"),
        ("pat", "arrival", "PAT   /   First quarter", "Latent dimensions"),
        ("fwi", "loss", "FWI   /   Packet loss", "Packets lost (%)"),
        ("pat", "noise", "PAT   /   Measurement noise", "Noise scale (σ)"),
    ]
    for ax, (dom, group, title, xlabel) in zip(axes.flat, specs):
        ax.set_title(title, pad=6)
        ax.set(xlabel=xlabel, ylabel="PSNR (dB)")
        ax.grid(axis="y", lw=0.55, color="#d7e0e6")
        ax.tick_params(length=0, pad=4)
        for m, color, ls, marker in [
            ("canvas", "#006a9e", "-", "o"),
            ("subset", "#be6000", "--", "s"),
            ("batch", "#596374", ":", "^"),
        ]:
            pairs = sorted((float(k), v) for k, v in curves[dom][m][group].items())
            if group == "arrival" and dom == "pat":
                pairs = [(x, y) for x, y in pairs if x <= 2048]
            x, y = zip(*pairs)
            ax.plot(
                x,
                y,
                color=color,
                ls=ls,
                lw=1.65,
                marker=marker,
                ms=3.5,
                markevery=5 if len(x) > 10 else 1,
                label=METHODS[m],
            )
        if group == "arrival":
            ax.set_xticks(
                [0, 640, 1280, 1920, 2560] if dom == "fwi" else [0, 512, 1024, 1536, 2048]
            )
        if group == "noise":
            ax.set_xticks([0, 0.25, 0.5, 0.75, 1])
    fig.legend(
        *axes[0, 0].get_legend_handles_labels(), loc="upper center", ncol=3, frameon=False
    )
    fig.savefig(path, metadata={"CreationDate": None})
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path("reference"))
    parser.add_argument("--output", type=Path, default=Path("outputs"))
    args = parser.parse_args()

    def read(name):
        return json.loads((args.source / f"{name}.json").read_text())

    report = tables(read("table1"), read("table2"))
    print(report)
    args.output.mkdir(exist_ok=True, parents=True)
    (args.output / "tables.txt").write_text(report)
    plot(read("curves"), args.output / "curves.pdf")


if __name__ == "__main__":
    main()
