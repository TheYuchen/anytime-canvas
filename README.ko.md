# Reconstruct as It Arrives

[English](README.md) · [简体中文](README.zh-CN.md) · [Español](README.es.md) · **한국어**

Additive fusion for anytime tomographic imaging.

조지 메이슨 대학교의 Yuchen Yuan, Hanhan Wu, Lei Yang이 쓴 논문으로 AAAI 2027에 게재될 예정입니다.

[대화형 데모](https://theyuchen.github.io/anytime-canvas/?lang=ko) · [논문](https://arxiv.org/abs/2612.32616) · [인용](#인용) · [모델 가중치](docs/checkpoints.md#weights)

<img src="docs/media/ring_pat.gif" width="100%" alt="모의 수중 음향 채널을 이용한 광음향 영상 복원 과정입니다. 영상 주위의 센서 16개가 각각 패킷 8개를 보냅니다. 채워진 점은 도착한 패킷을 나타냅니다. 4.1초에 패킷 128개 중 23개가 도착했고 영상의 PSNR은 31.1 dB입니다. 62.3초를 더 기다려 나머지 패킷을 받으면 PSNR이 0.5 dB 높아집니다. 모든 패킷이 필요한 디코더는 그때까지 영상을 표시할 수 없습니다.">

센서는 대상을 둘러싸거나 대상 위의 지표면을 따라 배치됩니다. 이 센서들은 속도가 느리고 패킷 손실이 발생하는 통신 경로를 통해 측정값을 패킷으로 나누어 보냅니다.

일반적인 디코더는 마지막 패킷을 기다리므로 가장 느린 통신 경로가 전체 대기 시간을 결정합니다. 먼저 도착한 패킷만으로 디코딩하면 일부 구조가 잘못된 위치에 나타날 수 있습니다.

수중 음향 채널을 모의한 결과, 센서 수를 16개에서 1,024개로 늘리자 마지막 패킷까지 걸리는 시간의 중앙값이 66초에서 106초로 늘었습니다. 전체 패킷의 8분의 1을 받는 데 걸리는 시간의 중앙값은 실험한 모든 규모에서 4.1초였습니다.

<img src="docs/media/wait_vs_nodes_paper.png" width="560" alt="센서가 16개에서 1,024개로 늘어나면 전체 수신 시간의 중앙값은 66초에서 106초로 증가하지만 처음 1/8을 받는 시간의 중앙값은 4.1초로 일정합니다.">

지금까지 받은 패킷으로 언제든 영상을 복원하고 패킷이 더 도착할수록 세부 구조를 선명하게 볼 수 있어야 합니다. 센서가 늘어나도 새 패킷 하나를 처리하는 데 드는 계산량은 일정해야 합니다.

모델은 패킷을 하나씩 독립적으로 처리해 영상과 위치가 맞는 작은 격자에 패턴을 그리고 칸마다 가중치를 부여합니다. 새 패킷의 가중 기여분을 누적하고, 영상이 필요할 때 그 합으로 복원합니다.

같은 패킷을 더하면 도착 순서에 관계없이 같은 캔버스를 얻고 융합 상태의 크기도 일정하게 유지됩니다. 나중에 패킷에 오류가 있다고 판명되더라도 그 기여분을 저장해 두었다면 한 번의 뺄셈으로 제거할 수 있습니다.

<img src="docs/media/toy.png" width="560" alt="점 음원 세 개의 역투영 예시입니다. 패킷 1개로 원호가 그려지고 2개로는 여러 교점이 생깁니다. 8개가 모이면 세 점이 뚜렷해집니다.">

*패킷을 1개, 2개, 8개 받았을 때의 예시입니다. 그림에서는 기하학적 규칙으로 점 음원 세 개의 역투영 원호를 그렸습니다. 실제 모델은 데이터에서 각 패킷의 패턴과 가중치를 학습합니다. [대화형 페이지에서 센서를 누르고 도착 순서를 바꿔 보세요](https://theyuchen.github.io/anytime-canvas/?lang=ko#why).*

신경망은 각 패킷의 기여분을 어디에 놓을지, 초기에 쌓인 합만으로 어떻게 선명한 영상을 복원할지 학습합니다.

영상이 안정되는 대로 복원 결과를 전달하고 늦게 도착한 패킷으로 세부 내용을 계속 보완할 수 있습니다.

이 저장소에는 센서의 잠재 벡터로 영상을 복원하는 융합 모델과 가중치, 테스트 샘플 10개의 잠재 벡터, 대화형 페이지가 포함되어 있습니다. 센서별 인코더는 별도로 공개할 예정이며 이번 배포에는 학습 코드가 포함되지 않습니다.

## 브라우저에서 사용해 보기

[대화형 데모](https://theyuchen.github.io/anytime-canvas/?lang=ko)에서는 미리 영상을 생성해 둔 광음향 테스트 샘플 6개와 지진파 테스트 샘플 4개를 재생할 수 있습니다. 시간축을 움직이거나 센서나 지오폰 그룹을 눌러 전송을 멈출 수 있습니다. 같은 패킷을 받은 두 어텐션 모델을 비교하고, 각 패킷의 기여 위치를 살펴보거나 잘못된 패킷을 제거해 보세요.

각 재생 상태는 링크로 공유할 수 있습니다. ‘Python 코드 복사’를 누르면 공개된 가중치와 [`examples/`](examples)의 잠재 벡터로 현재 영상을 재현하는 코드를 복사할 수 있습니다. 온라인 페이지에서는 캔버스 모델을 내려받아 브라우저에서 패킷을 하나씩 켜고 끌 수 있습니다. 조작 내용은 기기에만 남습니다. 로컬에서 재생하려면 `docs/`에서 `python -m http.server`를 실행하고 `localhost:8000`을 여세요.

## 설치 및 시작하기

```bash
pip install -e .                    # NumPy and matplotlib only
python scripts/verify_algebra.py    # order independence and exact revocation, on random payloads
python -m anytime.reference         # tables and curves from reference/

pip install -e ".[inference]"       # adds PyTorch for the canvas models
```

코드는 각 센서의 잠재 벡터를 입력으로 받습니다. [`examples/`](examples)에 데모에 쓰인 테스트 샘플 10개의 잠재 벡터가 있습니다. 융합 모델의 가중치 `anytime-canvas-pat.pt`와 `anytime-canvas-fwi.pt`는 [v1.0 릴리스](https://github.com/TheYuchen/anytime-canvas/releases/tag/v1.0)에서, 체크섬은 [모델 카드](docs/checkpoints.md#weights)에서 확인할 수 있습니다.

다음 코드는 패킷을 도착 순서대로 반영하고 언제든 영상을 복원하며, 나중에 패킷을 제거하는 방법을 보여 줍니다.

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

가중치, 데이터 준비 및 평가 절차는 [`docs/checkpoints.md`](docs/checkpoints.md), [`docs/data.md`](docs/data.md), [`docs/evaluation.md`](docs/evaluation.md)에서 확인할 수 있습니다.

## 캔버스의 작동 원리

각 센서는 측정값을 512차원 잠재 벡터로 인코딩한 뒤 64차원씩 패킷 8개로 나눕니다. 패킷이 도착하면 공유 신경망 φ가 패킷 내용과 센서 위치, 슬롯(조각) 번호를 함께 읽습니다. 고정 격자에 각각 256채널인 내용 지도 μ와 가중치 지도 λ를 만듭니다. 양수인 가중치는 모델의 확신 정도를 나타냅니다. 격자의 크기는 광음향 단층영상에서 8 × 8, 지진파 영상에서 7 × 7입니다.

지금까지 받은 패킷의 집합을 A라고 하면 캔버스는 가중치를 적용한 내용과 가중치를 각각 다음과 같이 더합니다.

$$H_A = H_0 + \sum_{(j,s)\in A} \lambda_{j,s}\,\mu_{j,s}, \qquad P_A = P_0 + \sum_{(j,s)\in A} \lambda_{j,s}, \qquad \hat{x}_A = \rho\left(H_A / P_A,\; P_A\right),$$

영상이 필요하면 공유 렌더러 ρ가 두 캔버스로 영상을 복원합니다. 지진파 영상에서는 ρ가 수신한 패킷이 덮는 격자 영역을 나타내는 3 × 7 × 7 지도도 읽습니다.

패킷 하나를 반영하려면 φ를 한 번 계산하고 한 번 더하면 됩니다. 패킷을 제거할 때는 한 번 빼면 됩니다. φ와 ρ의 매개변수 수는 센서 수와 무관합니다.

<img src="docs/media/architecture.png" width="100%" alt="각 센서의 인코더가 64차원 슬라이스 8개를 출력합니다. 공유 신경망 φ는 각 슬라이스와 해당 센서 및 슬롯 정보를 받아 8 × 8 격자에 가중치를 적용한 내용 맵 λμ를 만듭니다. 캔버스 H에는 곱 λμ를, 캔버스 P에는 가중치 λ를 더합니다. 패킷이 도착할 때마다 공유 렌더러 ρ가 두 캔버스에서 256 × 256 영상을 복원할 수 있습니다.">

이번 공개에는 학습 코드가 포함되지 않습니다. 학습 단계마다 전체 패킷 집합 하나와 부분 집합 두 개에 대해 손실을 계산합니다. 부분 집합은 각 센서의 패킷을 앞에서부터 일부만 선택하거나, 0.3에서 0.8 사이로 정한 확률로 각 패킷을 독립적으로 남겨 구성합니다. 자세한 내용은 논문 4절에 있습니다.

## 잘못된 패킷이 섞이면 어떻게 될까요?

<img src="docs/media/revoke_paper.gif" width="100%" alt="광음향 영상 복원 중 42번째 패킷에 다른 샘플의 데이터가 담겨 실제 피부선 위에 가짜 선이 나타납니다. 이때 PSNR은 24.3 dB입니다. 패킷 8개가 더 도착해도 가짜 선은 남아 있고 PSNR은 24.5 dB입니다. 잘못된 패킷의 기여분을 빼면 가짜 선이 사라지고 PSNR이 31.5 dB로 회복됩니다. 이어서 올바른 패킷을 다시 보냅니다.">

42번 패킷에 다른 테스트 샘플의 같은 센서, 같은 슬롯에 해당하는 데이터가 들어 있다고 가정합니다. 원래 비어 있는 영역에 실제로는 없는 구조가 나타납니다. 패킷 8개가 더 도착해도 다른 항이 이 패킷에 의존하지 않으므로 잘못된 기여분은 합에 그대로 남습니다.

저장해 둔 기여분을 빼면 나머지 패킷만으로 복원한 영상과 같은 결과를 얻습니다. 픽셀값 범위가 [0, 1]일 때 두 영상의 최대 픽셀 차이는 2.3 × 10⁻⁶입니다. 이후 올바른 패킷을 다시 보내면 오류 없이 수신했을 때와 같은 최종 결과를 얻습니다.

## 결과

각 센서에서 패킷을 하나씩 받으면 전체 데이터의 1/8이 모입니다. 이때 가산 캔버스는 광음향 테스트 세트에서 30.9 dB를 기록합니다. 모든 패킷을 받은 두 어텐션 모델의 점수는 각각 29.7 dB와 29.0 dB입니다. 같은 수신 비율에서 지진파 영상은 캔버스가 27.4 dB, 전체 데이터로 학습한 어텐션 모델이 16.8 dB를 기록합니다. 수신 비율이 1/8일 때의 수치는 논문의 패킷 도착 곡선에서 가져왔습니다. `python -m anytime.reference`를 실행하면 이 곡선을 다시 그릴 수 있습니다. 아래 표는 모든 패킷을 받았을 때와 50%가 유실됐을 때의 결과입니다.

<img src="docs/media/ring_fwi.gif" width="100%" alt="같은 모의 채널을 이용한 지진파 영상 복원 과정입니다. 속도 단면 위쪽의 지오폰 그룹 5개가 각각 패킷 8개를 보냅니다. 4.1초에 패킷 40개 중 4개가 도착했고 영상의 PSNR은 27.5 dB입니다. 마지막 패킷은 66.4초에 도착합니다.">

아래 표는 전체 테스트 세트의 PSNR(dB)입니다. OpenFWI CurveVel-A의 지진파 샘플 6,000개와 OADAT의 광음향 모의 원통 샘플 5,000개를 사용했습니다. 각 패킷은 독립적으로 유실됩니다. 두 어텐션 모델은 수신한 패킷을 함께 디코딩합니다. 하나는 전체 데이터로 학습했고 다른 하나는 캔버스와 같은 부분 수신 분포로 학습했습니다.

| | | 어텐션(전체 데이터 학습) | 어텐션(부분 데이터 학습) | 가산 캔버스 |
|---|---|---:|---:|---:|
| 지진파 | 전체 수신 | 27.79 | 28.07 | 28.08 |
| | 50% 손실 | 16.71 | 27.14 | 27.69 |
| 광음향 | 전체 수신 | 29.69 | 28.99 | 31.91 |
| | 50% 손실 | 24.32 | 28.86 | 31.52 |
| 센서가 N개일 때 융합 상태의 크기 | | ∝ N | ∝ N | 일정 |
| O(1) 패킷 제거 | | 불가 | 불가 | 가능 |

캔버스의 융합 상태 (H_A, P_A)는 크기가 고정되어 있습니다. 센서와 슬롯 번호로 패킷을 되돌릴 수 있도록 현재 합에 포함된 패킷의 기여분을 각각 캐시에 보관합니다. 캐시 크기는 포함된 패킷 수에 따라 늘어납니다. 논문에는 제거 실험(ablation), 특정 구간의 통신 두절, 측정 잡음, 정지 규칙에 관한 결과도 담겨 있습니다. `python -m anytime.reference`를 실행하면 [`reference/`](reference)에 저장된 점수로 두 표와 패킷 수신량에 따른 성능 곡선을 다시 그립니다.

## 인용

```bibtex
@inproceedings{yuan2027reconstruct,
  title     = {Reconstruct as It Arrives: Additive Fusion for Anytime Tomographic Imaging},
  author    = {Yuan, Yuchen and Wu, Hanhan and Yang, Lei},
  booktitle = {Proceedings of the AAAI Conference on Artificial Intelligence},
  year      = {2027}
}
```

## 라이선스

코드는 MIT 라이선스로 배포합니다. `examples/`와 `docs/data/`에 있는 샘플은 OADAT(CC BY-NC 4.0)와 OpenFWI(CC BY-NC-SA 4.0)에서 가져왔으며 각 데이터셋의 라이선스를 따릅니다. [`examples/LICENSE`](examples/LICENSE)와 [`docs/data/LICENSE`](docs/data/LICENSE)에서 자세한 내용을 확인할 수 있습니다. 제3자 라이선스 정보는 [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md)에 있습니다.
