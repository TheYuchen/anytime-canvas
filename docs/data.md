# From measurements to packets

The fusion model takes encoded node latents. Each node supplies a 512-dimensional vector. Slot `s` carries entries `64*s` through `64*s + 63`, in order, with the node index and slot number. The sensor encoders will be released separately.

| Domain | Nodes | Sensors per node | Packets | Output |
| --- | ---: | ---: | ---: | --- |
| FWI | 5 | 14 | 40 | 70 × 70 velocity field |
| PAT | 16 | 64 | 128 | 256 × 256 initial pressure |

## FWI

Obtain CurveVel-A from [OpenFWI](https://openfwi-lanl.github.io/). Each of the 60 file pairs contains 500 examples. The first 48 pairs in numerical order supply 24,000 training examples. Files 49 through 60 supply 6,000 evaluation examples. See [evaluation metrics](evaluation.md#table-1).

For each of the five sources, take 1,000 time samples at each of the 70 receivers. Apply the signed transform `sign(x) * log1p(abs(x))`, then map the transformed endpoints of [−27.11, 55.10] to [−1, 1]. Partition the receiver line into five consecutive groups. Each node sees all five sources at its receivers, along with normalized receiver positions. Map velocity labels from [1,500, 4,500] m/s to [−1, 1] for training.

## PAT

Obtain the simulated cylinders dataset from the [OADAT collection at ETH Zurich](https://doi.org/10.3929/ethz-b-000551512). Use the full `SCD_RawBP.h5`. The first 14,000 examples train the model, the next 1,000 form the validation set and the remaining 5,000 form the test set.

Read `vc_raw` at time indices 608 through 1,503 and all 1,024 transducers. In float32, divide each example by the standard deviation of its cropped signals, with a floor of 10⁻⁶. Store the resulting signals and `ground_truth` in float16 and cast back to float32 for inference. Split the ring into sixteen consecutive arcs and include normalized transducer positions in each input.

See [data and weight terms](../THIRD_PARTY_LICENSES.md) for attribution and licensing.
