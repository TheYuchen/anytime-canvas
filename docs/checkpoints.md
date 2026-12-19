# Additive canvas model card

These two fusion models reconstruct images from packets of encoded measurements. Use them to study how a reconstruction changes with packet order, missing sensors, or retransmission. Both were trained on simulated data and are intended for non-commercial research on the corresponding benchmarks. They have not been evaluated for clinical decisions or field deployment.

## Weights

| Download | Training data | Latents per image | Reconstruction | Bytes |
| --- | --- | --- | --- | ---: |
| [anytime-canvas-pat.pt](https://github.com/TheYuchen/anytime-canvas/releases/download/v1.0/anytime-canvas-pat.pt) | OADAT simulated cylinders | 16 × 512 | 256 × 256 initial pressure | 134,705,693 |
| [anytime-canvas-fwi.pt](https://github.com/TheYuchen/anytime-canvas/releases/download/v1.0/anytime-canvas-fwi.pt) | OpenFWI CurveVel-A | 5 × 512 | 70 × 70 velocity | 121,945,565 |

The PAT weights are provided under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) and the FWI weights under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Both are for non-commercial research only. See [dataset attribution](../THIRD_PARTY_LICENSES.md) and [training splits](evaluation.md#data-splits).

Each file contains the learned prior, packet contribution network, and renderer for one domain; the sensor encoders are released separately. Use latents from the matching encoders in the [sensor order](data.md), where each sensor (a node in the code) sends eight contiguous 64-dimensional slices. A different encoder can produce incompatible features even if its output has the same shape.

### SHA-256

Download the two weight files and [SHA256SUMS](https://github.com/TheYuchen/anytime-canvas/releases/download/v1.0/SHA256SUMS) from release v1.0, then run `sha256sum -c SHA256SUMS` in the same directory. The expected digests are:

```text
c82633792c2bb3fc71afc5afce3c014572c1055ce7dc79c5db13c1b7f37e5d95  anytime-canvas-fwi.pt
aec95e8f9884a83f99b4a84c78adfae39bac18521edef780effa884658845fd9  anytime-canvas-pat.pt
```

## Inference

Install PyTorch support with `python -m pip install -e '.[inference]'`. Place the weight files in the repository root and run the example there. The six [PAT examples](../examples/pat_latents.npy) use the same row order as the PAT entries in [samples.json](../examples/samples.json).

```python
import numpy as np
import torch
from anytime import load_model

model = load_model("pat", weights="anytime-canvas-pat.pt")
z = torch.from_numpy(np.load("examples/pat_latents.npy"))
stream = model.stream(batch_size=len(z))
prior = stream.render()
for node in range(16):
    stream.absorb(node, 0, z[:, node, :64])
preview = stream.render()
stream.revoke(0, 0)
without_first = stream.render()
stream.absorb(0, 0, z[:, 0, :64])
restored = stream.render()

batch = model.decode(z, arrivals=[[0] for _ in range(16)])
torch.testing.assert_close(restored, batch, atol=1e-3, rtol=0)
```

For FWI, use `load_model("fwi", weights="anytime-canvas-fwi.pt")` with [examples/fwi_latents.npy](../examples/fwi_latents.npy) (shape `[4, 5, 512]`) and iterate over five nodes. Set `device="cuda"` to keep the model and streaming state on a GPU. Images have shape `[B, 1, height, width]` with values in [0, 1].

For numerical comparisons on NVIDIA GPUs, use float32 without automatic mixed precision. TF32 convolutions can round the same packet differently when it is processed alone and when it is processed in a batch. To compare the two paths, set these options before running either one:

```python
torch.backends.cudnn.allow_tf32 = False
torch.backends.cuda.matmul.allow_tf32 = False
```

## Addresses and state

- Node and slot indices are zero-based, and slots range from 0 to 7. Revoke a packet before replacing it at the same address: a duplicate raises `ValueError`, and revoking an absent packet raises `KeyError`.
- `model.build(z, arrivals)` returns the unrendered state for a batch that shares one arrival set. Each entry in `arrivals` lists the slots received from one node. An empty list for every node gives the learned prior, and omitting `arrivals` selects every packet.
- `model.render(state)` reads the weighted mean H/P and the precision P (the summed weights). For FWI it also reads a 3 × 7 × 7 coverage map: one channel for all slots and one for each half of the slot range.
- `stream.state.size` counts fusion scalars per image: two 256 × 8 × 8 arrays for PAT, and two 256 × 7 × 7 arrays plus the coverage map for FWI. This size does not depend on the number of packets.
- `stream.absorb` and `stream.revoke` change only the contribution at the given address. Different addition orders can produce small floating-point differences. To revoke by address, the stream keeps each active packet's contribution in a separate cache, which grows with the number of active packets.

## File format

The loader expects a PyTorch state dictionary of tensors with the `decoder.` prefix. It loads on CPU with `weights_only=True`, checks all keys and shapes, and moves the model to the requested device; the domain selects the grid and renderer.

The two files are the canvas models behind the [arrival curves](evaluation.md#curves). The result tables in the README report the paper's scores on the full test splits and do not depend on the inference example above.
