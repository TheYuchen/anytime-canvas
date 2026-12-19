# Reconstruct as It Arrives

**English** · [简体中文](README.zh-CN.md) · [Español](README.es.md) · [한국어](README.ko.md)

Additive fusion for anytime tomographic imaging.

Yuchen Yuan, Hanhan Wu and Lei Yang, George Mason University. To appear at AAAI 2027.

[Interactive demo](https://theyuchen.github.io/anytime-canvas/) · [Cite](#citation) · [Weights](docs/checkpoints.md#weights)

<img src="docs/media/ring_pat.gif" width="100%" alt="One photoacoustic session on a simulated acoustic channel. Sixteen sensors around the image send eight packets each; filled dots are packets that have arrived. At 4.1 seconds, with 23 of 128 packets received, the image scores 31.1 dB; waiting 62.3 seconds more for the rest changes the score by 0.5 dB, and a decoder that needs every packet shows nothing until then.">

Sensors send their measurements to a fusion center as packets over slow links that drop some of them. We map each packet on its own to a contribution on a small canvas laid out like the image, and keep the sum of the contributions that have arrived. Because no contribution depends on any other packet, the sum can be rendered into an image after any packet, in any arrival order. A packet found to be wrong is removed by subtracting its contribution, and the fusion state keeps the same size however many sensors report.

This repository contains the fusion model (from the sensors' latents to the image), its released weights, the latents of ten test samples, and the interactive page. The per-sensor encoders will be released separately, and training code is not included.

## Why not wait for all packets

A learned reconstruction model normally sees the complete measurement, so over a lossy network it waits for the slowest link. On a simulated underwater acoustic channel with the parameters of deployed modems, the median wait for the last packet grows from 66 s to 106 s as the array grows from 16 to 1,024 sensors, while the first eighth of the packets arrives in a median of 4.1 s at every array size. Running the same model on that first eighth does not give a blurred version of the image: a model trained on complete data returns structure in the wrong places.

<img src="docs/media/wait_vs_nodes_paper.png" width="560" alt="Median time until every packet has arrived grows from 66 to 106 seconds as the array grows from 16 to 1,024 sensors, while the first eighth arrives after 4.1 seconds at every size.">

## How it works

Each sensor encodes its own measurement into a 512-dimensional latent and sends it as 8 packets of 64 dimensions. A shared network φ reads one packet together with its sensor position and slot (slice) index and returns a content map μ and a positive weight map λ, each with 256 channels on a fixed grid (8 × 8 for photoacoustic tomography, 7 × 7 for seismic imaging). For the set A of packets received so far,

$$H_A = H_0 + \sum_{(j,s)\in A} \lambda_{j,s}\,\mu_{j,s}, \qquad P_A = P_0 + \sum_{(j,s)\in A} \lambda_{j,s}, \qquad \hat{x}_A = \rho\left(H_A / P_A,\; P_A\right),$$

and a shared renderer ρ turns the two canvases into an image whenever one is requested (for seismic imaging, ρ also reads a 3 × 7 × 7 map of which grid cells the received packets cover). Absorbing a packet is one evaluation of φ and one addition; revoking it is one subtraction. Neither φ nor ρ has parameters that depend on the number of sensors.

<img src="docs/media/architecture.png" width="100%" alt="Per-sensor encoders produce 8 slices of 64 dimensions; a shared network φ maps each slice, with its sensor and slot, to a weighted content map λμ on an 8 by 8 grid; the products are summed into H and the weights into P, which a shared renderer ρ turns into a 256 by 256 image after any packet.">

The code starts from the sensors' latents. [`examples/`](examples) holds the latents of the ten test samples shown in the interactive demo, and the fusion weights `anytime-canvas-pat.pt` and `anytime-canvas-fwi.pt` are attached to the [v1.0 release](https://github.com/TheYuchen/anytime-canvas/releases/tag/v1.0), with checksums in [`docs/checkpoints.md`](docs/checkpoints.md#weights).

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

## Removing a wrong packet

<img src="docs/media/revoke_paper.gif" width="100%" alt="Packet 42 of a photoacoustic session carries another sample's payload and a false line appears above the real one (24.3 dB); it stays while eight more packets arrive (24.5 dB); one subtraction removes it (31.5 dB), and the right packet is then sent again.">

Packet 42 carries the payload of a different test sample for the same sensor and slot, and a false structure appears where the real image is empty. Its contribution stays in the sum while eight more packets arrive, since nothing else in the state depends on it. Subtracting the stored contribution recovers the image produced by the remaining packets alone, up to a maximum pixel difference of 2.3 × 10⁻⁶ on a [0, 1] scale; the right packet is then retransmitted and the session ends with the same result as a clean one.

## Results

With one packet from every sensor (an eighth of the data), the canvas on photoacoustic tomography scores 30.9 dB on the test set, above both attention baselines given every packet (29.7 and 29.0 dB). On seismic imaging at the same arrival it scores 27.4 dB, where attention trained on complete data scores 16.8 dB. These one-eighth scores come from the arrival curves in the paper, which `python -m anytime.reference` rebuilds; the table below covers all packets and 50% loss.

<img src="docs/media/ring_fwi.gif" width="100%" alt="One seismic session on the same simulated channel. Five receiver groups above the velocity section send eight packets each. At 4.1 seconds, with 4 of 40 packets received, the image scores 27.5 dB; the last packet arrives at 66.4 seconds.">

PSNR (dB) on the full test splits, 6,000 seismic (OpenFWI CurveVel-A) and 5,000 photoacoustic (OADAT, simulated cylinders) samples. Loss rows drop each packet independently. The two attention baselines fuse all received packets jointly; one is trained on complete data, the other on the same partial arrivals as the canvas.

| | | Attention, complete data | Attention, partial arrivals | Canvas |
|---|---|---:|---:|---:|
| Seismic | all packets | 27.79 | 28.07 | 28.08 |
| | 50% loss | 16.71 | 27.14 | 27.69 |
| Photoacoustic | all packets | 29.69 | 28.99 | 31.91 |
| | 50% loss | 24.32 | 28.86 | 31.52 |
| Fusion state size, N sensors | | ∝ N | ∝ N | constant |
| O(1) revoke | | no | no | yes |

The canvas state (H_A, P_A) has a fixed size; to revoke packets by address, the implementation also keeps each active packet's contribution, which grows with the number of packets received. Ablations, structured outages, measurement noise, and the stopping rule are in the paper. `python -m anytime.reference` rebuilds both result tables and the arrival curves from the scores in [`reference/`](reference).

## Try it

The [interactive demo](https://theyuchen.github.io/anytime-canvas/) replays pre-rendered sessions on six photoacoustic and four seismic test samples: move through a session in time, silence some sensors or receiver groups, compare the attention decoders on the same packets, watch where each packet lands on the canvas, and remove a wrong packet. Every replay state has its own link, and "Copy as Python" gives the few lines that reproduce the image on screen with the released weights and the latents in [`examples/`](examples). On the hosted page, a button downloads the canvas model and runs it in your browser, so that any single packet can be switched on or off; nothing is sent to a server. To open the replay locally, run `python -m http.server` in `docs/` and visit `localhost:8000`.

## Installation

```bash
pip install -e .                    # NumPy and matplotlib only
python scripts/verify_algebra.py    # order independence and exact revocation, on random payloads
python -m anytime.reference         # tables and curves from reference/

pip install -e ".[inference]"       # adds PyTorch for the canvas models
```

Weights, data preparation and the evaluation protocol are described in [`docs/checkpoints.md`](docs/checkpoints.md), [`docs/data.md`](docs/data.md) and [`docs/evaluation.md`](docs/evaluation.md). Training code is not part of this release; every training step supervises the full arrival set and two partial sets, drawn as per-sensor prefixes or as independent packet loss with a keep probability between 0.3 and 0.8 (paper, Section 4).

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

This work was supported in part by the National Science Foundation under Award 2513431 and by the Commonwealth Cyber Initiative (CCI) under grant HS-2Q26-046. This project was supported by resources provided by the Office of Research Computing at George Mason University (URL: https://orc.gmu.edu) and funded in part by grants from the National Science Foundation (Award Number 2018631).
