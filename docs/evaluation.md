# Reading the paper results

From the repository root, install the package with `python -m pip install -e .` and run

```sh
python -m anytime.reference
```

This reads three files of aggregate scores in [reference](../reference/) and writes the following files under `outputs/`. It runs offline on a CPU. Use `--output DIR` to choose another directory.

| Output | Contents |
| --- | --- |
| `tables.txt` | Tables 1 and 2, rounded to the precision used in the paper |
| `curves.pdf` | PSNR against arrival in both domains, packet loss in FWI and waveform noise in PAT |

The command displays the reported results directly from JSON. It runs without weights, node latents or sensor data. See [Canvas inference](checkpoints.md) to reconstruct images from latents.

## Data splits

CurveVel-A uses files 1–48 for training and files 49–60 for evaluation (6,000 images). OADAT-SCD uses the first 14,000 examples for training, the next 1,000 for validation and the final 5,000 for testing. See [data preparation](data.md) for signal processing and node layouts.

## Table 1

[Table 1](../reference/table1.json) compares the models on the same arrival sets. The complete set has 40 packets for FWI and 128 for PAT. A loss rate is a probability per packet. For each domain, Python's random generator starts at seed 0 and samples three masks at each rate, in the order 40%, 30%, 50%. A mask applies to the entire test split.

PSNR uses a peak of 1. Compute the mean squared error for each image in [0, 1], floor it at 10⁻¹² and average the resulting decibel values over images and then over arrival masks. For LPIPS on full PAT images, replicate grayscale across three channels, map to [−1, 1] and use the AlexNet backbone.

## Table 2

[table2.json](../reference/table2.json) pairs the PAT canvas and subset-trained attention under standard and augmented training. Each condition averages five shared arrival sets. The first two rows silence eight of sixteen nodes, either chosen uniformly without replacement or along one contiguous arc. The other rows retain slots 0, 2, 4 and 6, one random slot per node, independently sampled packets with keep probability 0.5, or the complete stream.

## Curves

[curves.json](../reference/curves.json) stores mean PSNR at each measured point. The loss sweep uses a separate set of masks from Table 1. With seed 0, each domain draws three masks at every loss rate from 0% to 60% in steps of 10 percentage points, then three permutations of the nodes. For each permutation, all nodes send slot 0 before any send slot 1, and the same order repeats for the remaining slots.

Arrival keys count latent dimensions, 64 per packet. FWI samples every packet through 2,560 dimensions. PAT samples every fourth packet through 8,192 dimensions. The PAT arrival panel shows the first quarter to resolve the crossing at 1,024 dimensions. At that point, the canvas reaches 30.86 dB against 29.69 dB for Batch with all packets.

The noise sweep adds Gaussian noise to the PAT waveforms before encoding. Each scale multiplies the standard deviation of the current batch of up to 32 samples. The generator restarts from seed 1234 at each scale. All packets arrive.
