"""Draw the README strip from the browser engine. Run with Python 3 and Node on PATH."""

import json
import subprocess
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from PIL import Image
from matplotlib.font_manager import FontProperties

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
FRAMES = """
const T = require('./docs/toy.js');
const frames = [1, 2, 8].map(n => {
  const ids = T.example.slice(0, n);
  const gray = T.pixels(T.build(ids));
  const rows = Array.from({length: T.size}, (_, j) =>
    Array.from(gray.subarray(j * T.size, (j + 1) * T.size)));
  return {ids, rows};
});
console.log(JSON.stringify({sensors: T.sensors, frames}));
"""


def main():
    data = json.loads(subprocess.check_output(["node", "-e", FRAMES], cwd=ROOT))
    ink, soft = "#222222", "#555555"
    regular = FontProperties(fname=DOCS / "fonts/SourceSerif4-Regular.ttf")
    italic = FontProperties(fname=DOCS / "fonts/SourceSerif4-It.ttf")
    fig, ax = plt.subplots(figsize=(9, 3.6), dpi=180)
    fig.subplots_adjust(0, 0, 1, 1)
    ax.set(xlim=(0, 900), ylim=(360, 0))
    ax.set_axis_off()
    ax.text(450, 22, "Toy illustration", ha="center", va="center", color=soft,
            fontproperties=italic, fontsize=15)
    for left, right in [(12, 368), (532, 888)]:
        ax.plot([left, right], [22, 22], color="#dddddd", lw=0.8)
    y, r = 180, 113
    for x, frame in zip([150, 450, 750], data["frames"]):
        half = r * len(frame["rows"]) / (len(frame["rows"]) - 1)
        ax.imshow(frame["rows"], cmap="gray", vmin=0, vmax=255, interpolation="bilinear",
                  origin="upper", extent=(x - half, x + half, y + half, y - half))
        ax.add_patch(plt.Circle((x, y), r, fill=False, color=ink, lw=0.9))
        for j, (dx, dy) in enumerate(data["sensors"]):
            arrived = j in frame["ids"]
            ax.plot([x + dx * (r + 2), x + dx * (r + 9)],
                    [y + dy * (r + 2), y + dy * (r + 9)], lw=1.1, color=ink)
            ax.add_patch(plt.Circle((x + dx * (r + 17), y + dy * (r + 17)), 4.3,
                                    facecolor=ink if arrived else "white",
                                    edgecolor=ink if arrived else "#8a8a8a", lw=1))
        count = len(frame["ids"])
        label = "1 packet" if count == 1 else f"{count} packets"
        ax.text(x, 335, label, ha="center", va="center", color=ink,
                fontproperties=regular, fontsize=16)
    fig.canvas.draw()
    gray = np.asarray(fig.canvas.buffer_rgba())[:, :, 0]
    Image.fromarray(gray).save(DOCS / "media/toy.png", optimize=True)
    plt.close(fig)


if __name__ == "__main__":
    main()
