# Reconstruct as It Arrives

**English** · [简体中文](README.zh-CN.md) · [Español](README.es.md) · [한국어](README.ko.md)

Additive fusion for anytime tomographic imaging.

Yuchen Yuan, Hanhan Wu and Lei Yang, George Mason University. To appear at AAAI 2027.

[Interactive demo](https://theyuchen.github.io/anytime-canvas/) · [Paper](https://arxiv.org/abs/2612.32616) · [Cite](#citation) · [Weights](docs/checkpoints.md#weights)

<img src="docs/media/ring_pat.gif" width="100%" alt="One photoacoustic session on a simulated acoustic channel. Sixteen sensors around the image send eight packets each; filled dots are packets that have arrived. At 4.1 seconds, with 23 of 128 packets received, the image scores 31.1 dB; waiting 62.3 seconds more for the rest changes the score by 0.5 dB, and a decoder that needs every packet shows nothing until then.">

Sensors around a target, or along the surface above it, send their measurements back as packets over slow, lossy links.

A normal decoder waits for the last packet, so the whole array waits on its slowest link, and running it early puts structure in the wrong places.

On a simulated underwater acoustic channel, the first eighth of the packets arrives in a median of 4.1 s at every array size, while the median wait for the last packet grows from 66 s to 106 s as the array grows from 16 to 1,024 sensors.

<img src="docs/media/wait_vs_nodes_paper.png" width="560" alt="Median time until every packet has arrived grows from 66 to 106 seconds as the array grows from 16 to 1,024 sensors, while the first eighth arrives after 4.1 seconds at every size.">

What you want is an image from whatever has arrived, one that improves with every packet, at a per-packet cost that does not grow with the number of sensors.

Our model gives every packet the same job: map it, on its own, to a weighted patch on a small grid laid out like the image, add the patch to a running sum, and render from that sum whenever you like.

Because the fusion is a sum, the same packets give the same canvas in any order, the fusion state keeps a fixed size, and a packet flagged as wrong comes back out with one subtraction if its contribution is kept.

<img src="docs/media/toy.png" width="560" alt="Toy back-projection of three point sources. One reading draws arcs, two leave several possible intersections, and eight bring out three spots.">

*Toy illustration at 1, 2 and 8 packets: hand-made back-projection arcs for three point sources. The trained model learns each packet's pattern and weight from data. [Click sensors and shuffle the order on the interactive page](https://theyuchen.github.io/anytime-canvas/#why).*

Training is what teaches the network where each patch lands and how to make a good image from an early sum.

So you can hand over a reconstruction as soon as the image settles, and keep refining it as late packets arrive.

This repo has the fusion model (from sensor latents to reconstructed images), the released weights, latents for ten test samples, and the interactive demo page. Per-sensor encoders will be released separately, and training code is not included.

## Try it in your browser

Open the [interactive demo](https://theyuchen.github.io/anytime-canvas/) to step through pre-rendered sessions on six photoacoustic and four seismic test samples. Scrub through time, click sensors or receiver groups to silence them, compare two attention baselines on the exact same packets, watch where each packet lands on the grid, and remove a wrong packet.

Every state on the page has its own shareable link, and "Copy as Python" gives you the few lines needed to reproduce the image on screen with our released weights and the latents in [`examples/`](examples). On the hosted page, you can also download the canvas model and run it right in your browser to switch any single packet on or off. Nothing leaves your computer. Want to open the replay locally? Run `python -m http.server` inside `docs/` and visit `localhost:8000`.

## Install and quickstart

```bash
pip install -e .                    # NumPy and matplotlib only
python scripts/verify_algebra.py    # order independence and exact revocation, on random payloads
python -m anytime.reference         # tables and curves from reference/

pip install -e ".[inference]"       # adds PyTorch for the canvas models
```

The code starts from the sensors' latents. [`examples/`](examples) holds the latents for the ten test samples from the interactive demo, and the fusion weights `anytime-canvas-pat.pt` and `anytime-canvas-fwi.pt` are attached to the [v1.0 release](https://github.com/TheYuchen/anytime-canvas/releases/tag/v1.0), with checksums in [`docs/checkpoints.md`](docs/checkpoints.md#weights).

Here is how to absorb packets as they arrive, render at any point, and revoke a packet later:

```python
import numpy as np, torch
from anytime import load_model

model = load_model("pat", weights="anytime-canvas-pat.pt")
z = torch.from_numpy(np.load("examples/pat_latents.npy"))   # [6 samples, 16 nodes, 512]

arrivals = [(node, slot) for slot in range(8) for node in range(16)]
stream = model.stream(batch_size=len(z))
for node, slot in arrivals:                   # packets in the order they come in
    stream.absorb(node, slot, z[:, node, 64 * slot : 64 * (slot + 1)])
    image = stream.render()                   # [batch, 1, 256, 256], values in [0, 1]
full = image                                  # every packet received

stream.revoke(4, 7)                           # subtracts the contribution stored when (4, 7) was absorbed

# one arrival set at once: for each node, the slots received so far
image = model.decode(z, arrivals=[[0, 1], [], [3]] + [[]] * 13)
```

For full details on weights, data preparation, and the evaluation protocol, see [`docs/checkpoints.md`](docs/checkpoints.md), [`docs/data.md`](docs/data.md), and [`docs/evaluation.md`](docs/evaluation.md).

## How the canvas works

Each sensor encodes its own measurement into a 512-dimensional latent and splits it into 8 packets of 64 dimensions. When a packet arrives, a shared network φ reads that packet along with its sensor position and slot (slice) index. It outputs two 256-channel maps on a fixed grid (8 × 8 for photoacoustic tomography, 7 × 7 for seismic imaging): a content map μ and a positive weight map λ that says how sure it is.

For the set A of packets received so far, the canvas simply adds them up:

$$H_A = H_0 + \sum_{(j,s)\in A} \lambda_{j,s}\,\mu_{j,s}, \qquad P_A = P_0 + \sum_{(j,s)\in A} \lambda_{j,s}, \qquad \hat{x}_A = \rho\left(H_A / P_A,\; P_A\right),$$

Whenever you want an image, a shared renderer ρ turns those two canvases into a reconstruction. (For seismic imaging, ρ also reads a 3 × 7 × 7 map of which grid cells the received packets cover.)

Because the update is plain addition, absorbing a packet takes one evaluation of φ and one addition. Revoking a packet takes one subtraction. Neither φ nor ρ has parameters that depend on the number of sensors.

<img src="docs/media/architecture.png" width="100%" alt="Per-sensor encoders produce 8 slices of 64 dimensions; a shared network φ maps each slice, with its sensor and slot, to a weighted content map λμ on an 8 by 8 grid; the products are summed into H and the weights into P, which a shared renderer ρ turns into a 256 by 256 image after any packet.">

Training code is not part of this release, though the training setup is simple: every step supervises the full arrival set along with two partial sets, drawn either as per-sensor prefixes or as independent packet loss with a keep probability between 0.3 and 0.8 (paper, Section 4).

## What if a wrong packet slips in?

<img src="docs/media/revoke_paper.gif" width="100%" alt="Packet 42 of a photoacoustic session carries another sample's payload and a false line appears above the real one (24.3 dB); it stays while eight more packets arrive (24.5 dB); one subtraction removes it (31.5 dB), and the right packet is then sent again.">

Suppose packet 42 arrives with the payload of a different test sample for the same sensor and slot. A false structure shows up where the real image is empty. While eight more packets arrive, that bad contribution sits in the sum untouched, because nothing else in the canvas state depends on it.

Subtracting the stored contribution pulls it back out. What remains recovers the image produced by the other packets alone, up to a maximum pixel difference of 2.3 × 10⁻⁶ on a [0, 1] scale. The right packet is then retransmitted, and the session finishes with the same result as a clean run.

## Results

How much image do you get from just one packet per sensor (an eighth of the data)? On photoacoustic tomography, the canvas already scores 30.9 dB on the test set, above both attention baselines even when they receive every packet (29.7 and 29.0 dB). On seismic imaging at that same eighth, the canvas scores 27.4 dB, where attention trained on complete data scores 16.8 dB. Those one-eighth scores come from the arrival curves in the paper (rebuilt by `python -m anytime.reference`); the table below covers all packets and 50% loss.

<img src="docs/media/ring_fwi.gif" width="100%" alt="One seismic session on the same simulated channel. Five receiver groups above the velocity section send eight packets each. At 4.1 seconds, with 4 of 40 packets received, the image scores 27.5 dB; the last packet arrives at 66.4 seconds.">

PSNR (dB) on the full test splits: 6,000 seismic samples (OpenFWI CurveVel-A) and 5,000 photoacoustic samples (OADAT, simulated cylinders). Loss rows drop each packet independently. Both attention baselines fuse all received packets jointly; one is trained on complete data, and the other on the same partial arrivals as the canvas.

| | | Attention, complete data | Attention, partial arrivals | Canvas |
|---|---|---:|---:|---:|
| Seismic | all packets | 27.79 | 28.07 | 28.08 |
| | 50% loss | 16.71 | 27.14 | 27.69 |
| Photoacoustic | all packets | 29.69 | 28.99 | 31.91 |
| | 50% loss | 24.32 | 28.86 | 31.52 |
| Fusion state size, N sensors | | ∝ N | ∝ N | constant |
| O(1) revoke | | no | no | yes |

The canvas state (H_A, P_A) itself stays fixed in size. To revoke packets by address, the implementation also keeps each active packet's contribution, and that cache grows with the number of packets received. Ablations, structured outages, measurement noise, and the stopping rule are in the paper. Run `python -m anytime.reference` to rebuild both result tables and the arrival curves from the scores in [`reference/`](reference).

## Citation

```bibtex
@inproceedings{yuan2027reconstruct,
  title     = {Reconstruct as It Arrives: Additive Fusion for Anytime Tomographic Imaging},
  author    = {Yuan, Yuchen and Wu, Hanhan and Yang, Lei},
  booktitle = {Proceedings of the AAAI Conference on Artificial Intelligence},
  year      = {2027}
}
```

## License

Code is released under the MIT License. Sample data under `examples/` and `docs/data/` is derived from OADAT (CC BY-NC 4.0) and OpenFWI (CC BY-NC-SA 4.0) and keeps those licenses; see [`examples/LICENSE`](examples/LICENSE) and [`docs/data/LICENSE`](docs/data/LICENSE). Third-party notices are in [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md).