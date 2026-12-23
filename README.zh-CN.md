# Reconstruct as It Arrives

[English](README.md) · **简体中文** · [Español](README.es.md) · [한국어](README.ko.md)

Additive fusion for anytime tomographic imaging.

Yuchen Yuan、Hanhan Wu 和 Lei Yang，乔治梅森大学。论文将发表于 AAAI 2027。

[交互演示](https://theyuchen.github.io/anytime-canvas/?lang=zh-CN) · [论文](https://arxiv.org/abs/2612.32616) · [引用](#引用) · [模型权重](docs/checkpoints.md#weights)

<img src="docs/media/ring_pat.gif" width="100%" alt="模拟水声信道中的一次光声成像。图像周围的 16 个传感器各发送 8 个包，实心点表示已到达的包。4.1 秒时，128 个包中已收到 23 个，图像的 PSNR 为 31.1 dB。再等 62.3 秒收齐其余的包，PSNR 提高 0.5 dB。需要全部数据包的解码器在此之前无法成像。">

传感器围在目标四周，或沿目标上方的地表排开。它们把测量数据分成包，经由速度慢、还会丢包的链路发回。

常规解码器要等数据收齐才能成像，整个阵列的等待时间就取决于最慢的那条链路。如果只把先到的包交给它，有些结构会出现在错误的位置。

在模拟水声信道上，阵列从 16 个传感器扩至 1,024 个时，等到最后一包的中位时间从 66 秒增至 106 秒。对测试的每种阵列规模，收到前八分之一的包所需时间的中位数都是 4.1 秒。

<img src="docs/media/wait_vs_nodes_paper.png" width="560" alt="阵列从 16 个传感器扩至 1,024 个时，收齐所有包的中位时间从 66 秒增至 106 秒，收到前八分之一的中位时间保持在 4.1 秒。">

我们希望用已经收到的包随时重建图像，随着更多包到达逐渐看清细节。同时，处理一个新包的计算量不应随传感器数量增加。

模型独立处理每个包，在一张与图像对齐的小网格上画出它的图案，并给各格赋予权重。每收到一个包，就把它的加权贡献加进总和，需要图像时再用当前的总和重建。

同一批包无论按什么顺序相加，得到的画布都一样，融合状态的大小也固定不变。如果后来发现某个包有错，只要事先保留了这个包的贡献，做一次减法就能撤回。

<img src="docs/media/toy.png" width="560" alt="三个点声源的反投影示意图。收到 1 个包时只能画出圆弧，收到 2 个包时有多个可能的交点，收到 8 个包后三个声源的位置清晰可见。">

*简化示意图展示了收到 1、2、8 个包时的反投影结果。图中三个点声源对应的圆弧由几何规则画出，实际模型则从数据中学习每个包的图案和权重。[到交互页点按传感器，试试打乱到达顺序](https://theyuchen.github.io/anytime-canvas/?lang=zh-CN#why)。*

通过训练，网络学会把各包的贡献放到合适的位置，也学会在只收到少量包时就用累积的结果重建图像。

图像趋于稳定时就可以交付重建结果。后续有包到达，还可以继续细化或修正图像。

本仓库提供从传感器的潜在向量重建图像的融合模型及其权重、十个测试样本的潜在向量和交互页面。传感器编码器将另行发布，本次不含训练代码。

## 在浏览器中试用

打开[交互演示](https://theyuchen.github.io/anytime-canvas/?lang=zh-CN)，可以回放 6 个光声测试样本和 4 个地震测试样本的预渲染图像。拖动时间轴，点按传感器或检波器组让它停止发送，比较两个注意力基线在同一批包上的表现，查看每个包在网格上的落点，或试着撤回一个错包。

每个回放状态都有可分享的链接。点按“复制 Python 代码”，即可用发布的权重和 [`examples/`](examples) 中的潜在向量复现当前图像。在线演示还可下载画布模型，直接在浏览器中逐包开关，操作数据保留在本机。要在本地回放，可在 `docs/` 下运行 `python -m http.server`，然后访问 `localhost:8000`。

## 安装与快速上手

```bash
pip install -e .                    # NumPy and matplotlib only
python scripts/verify_algebra.py    # order independence and exact revocation, on random payloads
python -m anytime.reference         # tables and curves from reference/

pip install -e ".[inference]"       # adds PyTorch for the canvas models
```

代码以各传感器的潜在向量为输入。[`examples/`](examples) 包含演示中十个测试样本的潜在向量。融合权重 `anytime-canvas-pat.pt` 和 `anytime-canvas-fwi.pt` 见 [v1.0 发布页](https://github.com/TheYuchen/anytime-canvas/releases/tag/v1.0)，校验值见 [模型卡](docs/checkpoints.md#weights)。

下面的代码按到达顺序接收数据包，随时重建图像，之后还可以撤回已收到的包。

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

权重、数据准备和评测协议分别见 [`docs/checkpoints.md`](docs/checkpoints.md)、[`docs/data.md`](docs/data.md) 和 [`docs/evaluation.md`](docs/evaluation.md)。

## 画布的工作原理

每个传感器把测量数据编码为一个 512 维的潜在向量，拆成 8 个包，每包 64 维。每收到一个包，共享网络 φ 就读取包的内容、传感器位置和槽位（切片）编号，在固定网格上输出内容图 μ 和正权重图 λ。两张图各有 256 个通道，权重表示模型的把握程度。光声层析成像的网格为 8 × 8，地震成像为 7 × 7。

记已收到的包的集合为 A。画布分别累加加权内容和权重。

$$H_A = H_0 + \sum_{(j,s)\in A} \lambda_{j,s}\,\mu_{j,s}, \qquad P_A = P_0 + \sum_{(j,s)\in A} \lambda_{j,s}, \qquad \hat{x}_A = \rho\left(H_A / P_A,\; P_A\right),$$

需要图像时，共享渲染器 ρ 用这两块画布重建图像。地震成像时，ρ 还会读取一张 3 × 7 × 7 的图，表示已收到的包覆盖了哪些网格区域。

加入一个包只需计算一次 φ，再做一次加法。撤回一个包只需一次减法。φ 和 ρ 的参数量都不随传感器数量改变。

<img src="docs/media/architecture.png" width="100%" alt="每个传感器的编码器输出 8 个 64 维切片。共享网络 φ 根据每个切片及其传感器和槽位，在 8 × 8 网格上生成加权内容图 λμ。画布 H 累加 λμ，画布 P 累加权重 λ。每收到一个包，共享渲染器 ρ 就能用这两块画布重建一幅 256 × 256 的图像。">

本次发布不含训练代码。训练时，每一步同时监督完整到达和两种部分到达状态。生成部分到达状态时，可以为每个传感器截取不同长度的包序列前缀，也可以把每包的保留概率设为 0.3 至 0.8 之间的值，再独立抽样。详见论文第 4 节。

## 混进一个错包会怎样？

<img src="docs/media/revoke_paper.gif" width="100%" alt="在一次光声成像中，第 42 个包误带了另一个样本的数据，真实的皮肤线上方出现了一条假线，此时 PSNR 为 24.3 dB。又收到 8 个包后，假线仍在，PSNR 为 24.5 dB。减去错包的贡献后，假线消失，PSNR 回升至 31.5 dB。随后重传正确的数据包。">

假设第 42 号包带了另一个测试样本中同一传感器、同一槽位的数据。原本空白的区域出现了假影。随后又收到 8 个包，因为其他项都与错包无关，它的贡献一直留在总和里。

减去保存的这份贡献，就能恢复仅用其余包重建的图像。在 [0, 1] 的像素值范围内，两幅图的最大像素差为 2.3 × 10⁻⁶。随后重传正确的数据包，最终图像与正常接收时一致。

## 结果

每个传感器各送达一个包时，接收端就有了全部数据的八分之一。此时加性画布在光声测试集上的 PSNR 为 30.9 dB，高于两个注意力模型收齐所有包时的 29.7 和 29.0 dB。在地震成像中，同样的到达比例下，画布达到 27.4 dB，用完整数据训练的注意力模型为 16.8 dB。八分之一处的数值取自论文中的到达曲线，运行 `python -m anytime.reference` 可重绘这些曲线。下表列出全部到达和丢包 50% 两种情况。

<img src="docs/media/ring_fwi.gif" width="100%" alt="同一模拟信道上的一次地震成像。速度剖面上方的 5 个检波器组各发送 8 个包。4.1 秒时，40 个包中已收到 4 个，图像的 PSNR 为 27.5 dB。最后一包在 66.4 秒时到达。">

下表给出两个完整测试集的 PSNR（dB）。地震测试集包含 OpenFWI CurveVel-A 的 6,000 个样本，光声测试集包含 OADAT 的 5,000 个模拟圆柱体样本。丢包条件下，每个包独立丢失。两个注意力模型都采用联合解码，一个用完整数据训练，另一个和加性画布一样用部分到达的数据训练。

| | | 注意力（完整数据训练） | 注意力（部分数据训练） | 加性画布 |
|---|---|---:|---:|---:|
| 地震 | 全部到达 | 27.79 | 28.07 | 28.08 |
| | 丢包 50% | 16.71 | 27.14 | 27.69 |
| 光声 | 全部到达 | 29.69 | 28.99 | 31.91 |
| | 丢包 50% | 24.32 | 28.86 | 31.52 |
| 融合状态大小（N 为传感器数） | | ∝ N | ∝ N | 固定 |
| O(1) 撤回 | | 不支持 | 不支持 | 支持 |

画布的融合状态 (H_A, P_A) 大小固定。为了能按传感器和槽位撤回数据包，程序还会单独缓存每个活跃包的贡献。缓存大小随活跃包数量增长。论文还报告了消融实验、成片失联、测量噪声和停止规则的结果。运行 `python -m anytime.reference` 可用 [`reference/`](reference) 中的分数重新生成两张结果表和到达曲线。

## 引用

```bibtex
@inproceedings{yuan2027reconstruct,
  title     = {Reconstruct as It Arrives: Additive Fusion for Anytime Tomographic Imaging},
  author    = {Yuan, Yuchen and Wu, Hanhan and Yang, Lei},
  booktitle = {Proceedings of the AAAI Conference on Artificial Intelligence},
  year      = {2027}
}
```

## 许可

代码采用 MIT 许可。`examples/` 和 `docs/data/` 的样本来自 OADAT（CC BY-NC 4.0）和 OpenFWI（CC BY-NC-SA 4.0），沿用各自的许可。详见 [`examples/LICENSE`](examples/LICENSE) 和 [`docs/data/LICENSE`](docs/data/LICENSE)。第三方声明见 [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md)。
