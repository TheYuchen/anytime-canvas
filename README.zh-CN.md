# Reconstruct as It Arrives

[English](README.md) · **简体中文** · [Español](README.es.md) · [한국어](README.ko.md)

Additive fusion for anytime tomographic imaging.

Yuchen Yuan、Hanhan Wu 和 Lei Yang，乔治梅森大学。论文将发表于 AAAI 2027。

[交互演示](https://theyuchen.github.io/anytime-canvas/?lang=zh-CN) · [引用](#引用) · [模型权重](docs/checkpoints.md#weights)

<img src="docs/media/ring_pat.gif" width="100%" alt="模拟水声信道中的一次光声成像。图像周围的 16 个传感器各发送 8 个包，实心点表示已到达的包。4.1 秒时，128 个包中已收到 23 个，图像的 PSNR 为 31.1 dB。再等 62.3 秒收齐其余的包，PSNR 提高 0.5 dB。需要全部数据包的解码器在此之前无法成像。">

传感器把测量数据分成数据包，经由又慢又会丢包的链路发往融合中心。融合中心独立计算每个包的贡献，再把它们累加到一块与图像对齐的小画布上。无论数据包以什么顺序到达，每收到一个包就能用当前的画布重建图像。发现错包时，减去它的贡献即可。即使接入更多传感器，融合状态的大小也保持不变。

本仓库提供从传感器的潜在向量重建图像的融合模型及其权重、十个测试样本的潜在向量和交互页面。传感器编码器将另行发布，本次不含训练代码。

## 为什么不等包都到齐

重建模型通常以完整的测量数据为输入，在会丢包的网络里，等数据收齐要看最慢的那条链路。我们用实际部署的调制解调器参数模拟了水声信道，发现阵列从 16 个传感器扩至 1,024 个时，最后一包到达的中位时间从 66 s 增至 106 s，而收到前八分之一数据包的中位时间始终为 4.1 s。如果只把这八分之一的数据交给用完整数据训练的模型，得到的不是一张模糊的图，而是结构出现在错误位置的图。

<img src="docs/media/wait_vs_nodes_paper.png" width="560" alt="阵列从 16 个传感器扩至 1,024 个时，收齐所有包的中位时间从 66 秒增至 106 秒，收到前八分之一的中位时间保持在 4.1 秒。">

## 工作原理

每个传感器把测量值编码成一个 512 维的潜在向量，分成 8 个包发送，每包 64 维。共享网络 φ 读取单个数据包及其传感器位置和槽位（切片）编号，输出内容图 μ 和正权重图 λ。两张图各有 256 个通道，网格大小固定，光声层析成像为 8 × 8，地震成像为 7 × 7。记已收到的包的集合为 A，则

$$H_A = H_0 + \sum_{(j,s)\in A} \lambda_{j,s}\,\mu_{j,s}, \qquad P_A = P_0 + \sum_{(j,s)\in A} \lambda_{j,s}, \qquad \hat{x}_A = \rho\left(H_A / P_A,\; P_A\right),$$

需要图像时，共享渲染器 ρ 根据这两块画布重建图像。地震成像时，ρ 还会读取一张 3 × 7 × 7 的覆盖图，记录已收到的包覆盖了哪些网格单元。每收到一个包，只需计算一次 φ，再做一次加法。撤回时减去该包的贡献即可。φ 和 ρ 的参数都不依赖于传感器数量。

<img src="docs/media/architecture.png" width="100%" alt="每个传感器的编码器输出 8 个 64 维切片。共享网络 φ 根据每个切片及其传感器和槽位，在 8 × 8 网格上生成加权内容图 λμ。画布 H 累加 λμ，画布 P 累加权重 λ。每收到一个包，共享渲染器 ρ 就能用这两块画布重建一幅 256 × 256 的图像。">

代码以各传感器的潜在向量为输入。[`examples/`](examples) 包含演示中十个测试样本的潜在向量。融合权重 `anytime-canvas-pat.pt` 和 `anytime-canvas-fwi.pt` 见 [v1.0 发布页](https://github.com/TheYuchen/anytime-canvas/releases/tag/v1.0)，校验值见 [模型卡](docs/checkpoints.md#weights)。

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

## 撤回错包

<img src="docs/media/revoke_paper.gif" width="100%" alt="在一次光声成像中，第 42 个包误带了另一个样本的数据，真实的皮肤线上方出现了一条假线，此时 PSNR 为 24.3 dB。又收到 8 个包后，假线仍在，PSNR 为 24.5 dB。减去错包的贡献后，假线消失，PSNR 回升至 31.5 dB。随后重传正确的数据包。">

第 42 个包误带了另一个测试样本中同一传感器、同一槽位的数据，图中原本空白的区域出现了假影。随后又收到 8 个包，错包的贡献仍留在总和里。由于其他项都与它无关，减去这份贡献就能恢复仅用其余包重建的图像。在 [0, 1] 的像素值范围内，两幅图的最大像素差为 2.3 × 10⁻⁶。随后重传正确的数据包，最终图像与正常接收时一致。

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

## 动手试试

[交互演示](https://theyuchen.github.io/anytime-canvas/?lang=zh-CN) 提供 6 个光声和 4 个地震测试样本的预渲染回放。拖动时间轴，可以查看不同到达时刻的图像。你还可以让部分传感器或检波器组停止发送，比较不同注意力解码器处理同一批包的结果，查看每个包在画布上的作用位置，或撤回一个错包。每个回放状态都有直达链接。点按“复制 Python 代码”即可得到几行代码，配合已发布的权重和 [`examples/`](examples) 中的潜在向量复现当前图像。在线页面还提供模型下载按钮。加载后，画布模型在本机浏览器中运行，可以逐包开关，操作数据不会上传。要在本机查看回放，请在 `docs/` 目录运行 `python -m http.server`，再打开 `localhost:8000`。

## 安装

```bash
pip install -e .                    # NumPy and matplotlib only
python scripts/verify_algebra.py    # order independence and exact revocation, on random payloads
python -m anytime.reference         # tables and curves from reference/

pip install -e ".[inference]"       # adds PyTorch for the canvas models
```

模型权重、数据准备和评测方法分别见 [模型卡](docs/checkpoints.md)、[数据说明](docs/data.md)和[评测说明](docs/evaluation.md)。本次发布不含训练代码。画布模型每个训练步骤都同时监督完整到达和两种部分到达状态。部分到达状态可以按传感器独立抽取不同长度的前缀，也可以将每包的保留概率设为 0.3 至 0.8 之间的值，再独立抽样。详见论文第 4 节。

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

本研究获美国国家科学基金会（NSF，项目编号 2513431）和 Commonwealth Cyber Initiative（CCI，项目编号 HS-2Q26-046）部分资助。[乔治梅森大学研究计算办公室](https://orc.gmu.edu)提供了计算资源，这些资源的经费部分来自 NSF 项目 2018631。
