# Reconstruct as It Arrives

[English](README.md) · [简体中文](README.zh-CN.md) · [Español](README.es.md) · **한국어**

Additive fusion for anytime tomographic imaging.

조지 메이슨 대학교의 Yuchen Yuan, Hanhan Wu, Lei Yang이 쓴 논문으로 AAAI 2027에 게재될 예정입니다.

[대화형 데모](https://theyuchen.github.io/anytime-canvas/?lang=ko) · [인용](#인용) · [모델 가중치](docs/checkpoints.md#weights)

<img src="docs/media/ring_pat.gif" width="100%" alt="모의 수중 음향 채널을 이용한 광음향 영상 복원 과정입니다. 영상 주위의 센서 16개가 각각 패킷 8개를 보냅니다. 채워진 점은 도착한 패킷을 나타냅니다. 4.1초에 패킷 128개 중 23개가 도착했고 영상의 PSNR은 31.1 dB입니다. 62.3초를 더 기다려 나머지 패킷을 받으면 PSNR이 0.5 dB 높아집니다. 모든 패킷이 필요한 디코더는 그때까지 영상을 표시할 수 없습니다.">

센서는 측정값을 패킷으로 나누어 융합 센터에 보냅니다. 전송 속도가 느리고 도중에 패킷이 유실되기도 합니다. 각 패킷이 영상의 어느 위치에 얼마나 기여하는지를 다른 패킷과 독립적으로 계산해 영상과 좌표가 일치하는 작은 캔버스에 더합니다. 도착 순서에 관계없이 패킷을 받을 때마다 영상을 복원할 수 있습니다. 잘못된 패킷이 발견되면 그 기여분만 뺍니다. 센서가 늘어나도 융합 상태의 크기는 그대로입니다.

이 저장소에는 센서의 잠재 벡터로 영상을 복원하는 융합 모델과 가중치, 테스트 샘플 10개의 잠재 벡터, 대화형 페이지가 포함되어 있습니다. 센서별 인코더는 별도로 공개할 예정이며 이번 배포에는 학습 코드가 포함되지 않습니다.

## 왜 모든 패킷을 기다리지 않는가

복원 모델은 대개 전체 측정값으로 학습합니다. 패킷이 유실되는 네트워크에서 모든 데이터를 모으려면 가장 느린 링크까지 기다려야 합니다. 실제 운용 중인 모뎀의 설정값으로 수중 음향 채널을 모의했습니다. 센서 수를 16개에서 1,024개로 늘리면 마지막 패킷이 도착하는 시간의 중앙값은 66초에서 106초로 늘어납니다. 처음 1/8을 받는 시간의 중앙값은 4.1초로 일정합니다. 전체 데이터로 학습한 모델에 이 1/8만 입력하면 단순한 흐림으로는 설명할 수 없는 오류가 생깁니다. 일부 구조가 엉뚱한 위치에 나타납니다.

<img src="docs/media/wait_vs_nodes_paper.png" width="560" alt="센서가 16개에서 1,024개로 늘어나면 전체 수신 시간의 중앙값은 66초에서 106초로 증가하지만 처음 1/8을 받는 시간의 중앙값은 4.1초로 일정합니다.">

## 동작 원리

각 센서는 측정값을 512차원 잠재 벡터로 인코딩하고 64차원씩 8개 패킷으로 나누어 보냅니다. 공유 신경망 φ는 패킷 하나와 센서 위치, 슬롯(슬라이스) 인덱스를 입력받아 내용 맵 μ와 양의 가중치 맵 λ를 출력합니다. 두 맵은 각각 256개 채널로 구성되며 고정 격자의 크기는 광음향 단층촬영에서 8 × 8, 지진파 영상에서 7 × 7입니다. 지금까지 받은 패킷의 집합을 A라 하면 다음 식으로 영상을 복원합니다.

$$H_A = H_0 + \sum_{(j,s)\in A} \lambda_{j,s}\,\mu_{j,s}, \qquad P_A = P_0 + \sum_{(j,s)\in A} \lambda_{j,s}, \qquad \hat{x}_A = \rho\left(H_A / P_A,\; P_A\right),$$

영상이 필요할 때마다 공유 렌더러 ρ가 두 캔버스에서 영상을 복원합니다. 지진파 영상에서는 ρ가 수신한 패킷이 격자의 어느 칸을 덮는지 나타내는 3 × 7 × 7 크기의 커버리지 맵도 읽습니다. 패킷 하나를 반영하려면 φ를 한 번 계산해 결과를 상태에 더합니다. 패킷을 되돌릴 때는 해당 기여분만 뺍니다. φ와 ρ의 매개변수는 센서 수에 따라 달라지지 않습니다.

<img src="docs/media/architecture.png" width="100%" alt="각 센서의 인코더가 64차원 슬라이스 8개를 출력합니다. 공유 신경망 φ는 각 슬라이스와 해당 센서 및 슬롯 정보를 받아 8 × 8 격자에 가중치를 적용한 내용 맵 λμ를 만듭니다. 캔버스 H에는 곱 λμ를, 캔버스 P에는 가중치 λ를 더합니다. 패킷이 도착할 때마다 공유 렌더러 ρ가 두 캔버스에서 256 × 256 영상을 복원할 수 있습니다.">

코드는 각 센서의 잠재 벡터를 입력으로 받습니다. [`examples/`](examples)에 데모에 쓰인 테스트 샘플 10개의 잠재 벡터가 있습니다. 융합 모델의 가중치 `anytime-canvas-pat.pt`와 `anytime-canvas-fwi.pt`는 [v1.0 릴리스](https://github.com/TheYuchen/anytime-canvas/releases/tag/v1.0)에서, 체크섬은 [모델 카드](docs/checkpoints.md#weights)에서 확인할 수 있습니다.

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

## 잘못된 패킷 되돌리기

<img src="docs/media/revoke_paper.gif" width="100%" alt="광음향 영상 복원 중 42번째 패킷에 다른 샘플의 데이터가 담겨 실제 피부선 위에 가짜 선이 나타납니다. 이때 PSNR은 24.3 dB입니다. 패킷 8개가 더 도착해도 가짜 선은 남아 있고 PSNR은 24.5 dB입니다. 잘못된 패킷의 기여분을 빼면 가짜 선이 사라지고 PSNR이 31.5 dB로 회복됩니다. 이어서 올바른 패킷을 다시 보냅니다.">

42번째 패킷에는 같은 센서와 슬롯에 해당하는 다른 테스트 샘플의 데이터가 들어 있습니다. 그래서 실제로는 비어 있는 곳에 가짜 구조가 나타납니다. 패킷 8개가 더 도착해도 잘못된 기여분은 합에 남아 있습니다. 다른 항들은 이 패킷에 의존하지 않으므로 저장해 둔 기여분을 빼면 나머지 패킷만으로 복원한 영상이 나옵니다. 픽셀값 범위가 [0, 1]일 때 이 패킷을 처음부터 받지 않은 경우와 비교한 최대 픽셀 차이는 2.3 × 10⁻⁶입니다. 올바른 패킷을 다시 보내면 오류 없이 수신했을 때와 같은 최종 영상을 얻습니다.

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

## 직접 사용해 보기

[대화형 데모](https://theyuchen.github.io/anytime-canvas/?lang=ko)에서 광음향 테스트 샘플 6개와 지진파 테스트 샘플 4개의 복원 과정을 미리 생성한 영상으로 볼 수 있습니다. 시간 슬라이더를 움직이거나 일부 센서와 지오폰 그룹의 전송을 끌 수 있습니다. 같은 패킷을 받은 어텐션 디코더들의 결과를 비교하고 각 패킷이 캔버스의 어디에 기여하는지 살펴보거나 잘못된 패킷을 되돌릴 수도 있습니다. 각 재생 상태에는 해당 시점으로 바로 연결되는 링크가 있습니다. ‘Python 코드 복사’를 누르면 공개된 가중치와 [`examples/`](examples)의 잠재 벡터로 화면에 보이는 영상을 재현하는 코드 몇 줄을 복사할 수 있습니다. 웹페이지에서 버튼을 눌러 캔버스 모델을 내려받으면 브라우저에서 직접 실행해 패킷을 하나씩 켜고 끌 수 있습니다. 조작 내용은 외부로 전송되지 않습니다. 로컬에서 재생하려면 `docs/`에서 `python -m http.server`를 실행한 뒤 `localhost:8000`을 열면 됩니다.

## 설치

```bash
pip install -e .                    # NumPy and matplotlib only
python scripts/verify_algebra.py    # order independence and exact revocation, on random payloads
python -m anytime.reference         # tables and curves from reference/

pip install -e ".[inference]"       # adds PyTorch for the canvas models
```

자세한 내용은 [모델 가중치](docs/checkpoints.md), [데이터 준비](docs/data.md), [평가 방법](docs/evaluation.md)에서 확인할 수 있습니다. 이번 배포에는 학습 코드가 포함되지 않습니다. 캔버스 모델은 각 학습 단계에서 전체 패킷을 받은 경우와 두 가지 부분 수신 상태를 함께 학습합니다. 부분 수신 상태는 센서마다 앞에서부터 임의의 개수만큼 패킷을 받거나, 0.3과 0.8 사이에서 정한 확률로 각 패킷을 독립적으로 남겨 구성합니다. 논문 4절에서 자세히 설명합니다.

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

이 연구는 미국 국립과학재단(NSF, 과제 번호 2513431)과 Commonwealth Cyber Initiative(CCI, 과제 번호 HS-2Q26-046)의 지원을 일부 받았습니다. 조지 메이슨 대학교의 [Office of Research Computing](https://orc.gmu.edu)에서 제공한 컴퓨팅 자원은 미국 국립과학재단의 지원(과제 번호 2018631)으로 일부 마련되었습니다.
