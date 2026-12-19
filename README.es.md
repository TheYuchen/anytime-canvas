# Reconstruct as It Arrives

[English](README.md) · [简体中文](README.zh-CN.md) · **Español** · [한국어](README.ko.md)

Additive fusion for anytime tomographic imaging.

Yuchen Yuan, Hanhan Wu y Lei Yang, Universidad George Mason. El artículo se publicará en AAAI 2027.

[Demo interactiva](https://theyuchen.github.io/anytime-canvas/?lang=es) · [Citar](#cómo-citar) · [Pesos del modelo](docs/checkpoints.md#weights)

<img src="docs/media/ring_pat.gif" width="100%" alt="Sesión de tomografía fotoacústica en un canal acústico simulado. Los 16 sensores que rodean la imagen envían 8 paquetes cada uno. Los puntos rellenos indican los paquetes recibidos. A los 4.1 segundos han llegado 23 de los 128 paquetes y la PSNR es de 31.1 dB. Esperar otros 62.3 segundos para recibir el resto aumenta la PSNR en 0.5 dB. Un decodificador que necesita todos los paquetes no muestra ninguna imagen hasta entonces.">

Los sensores envían sus mediciones en paquetes a un centro de fusión a través de enlaces lentos y con pérdidas. Cada paquete aporta por separado una contribución a un pequeño lienzo alineado con la imagen. El centro acumula esas contribuciones y puede reconstruir la imagen tras cada llegada, en cualquier orden. Si detecta un paquete erróneo, basta con restar su contribución. El tamaño del estado de fusión se mantiene constante al aumentar el número de sensores.

Este repositorio incluye el modelo de fusión que reconstruye la imagen a partir de los vectores latentes de los sensores, sus pesos, los vectores latentes de diez muestras de prueba y la página interactiva. Los codificadores de los sensores se publicarán por separado. El código de entrenamiento no se incluye en esta versión.

## ¿Por qué no esperar a que lleguen todos los paquetes?

Los modelos de reconstrucción suelen entrenarse con mediciones completas. En una red con pérdidas, reunir todos los datos exige esperar al enlace más lento. Simulamos un canal acústico submarino con parámetros de módems en servicio. Al pasar de 16 a 1,024 sensores, la mediana del tiempo de llegada del último paquete aumenta de 66 s a 106 s. La del primer octavo de los paquetes se mantiene en 4.1 s. Al aplicar ese mismo modelo al primer octavo, el error va más allá de la pérdida de nitidez. El modelo entrenado con datos completos sitúa algunas estructuras en lugares equivocados.

<img src="docs/media/wait_vs_nodes_paper.png" width="560" alt="Al pasar de 16 a 1,024 sensores, la mediana del tiempo de recepción de todos los paquetes sube de 66 a 106 segundos. La del primer octavo se mantiene en 4.1 segundos.">

## Cómo funciona

Cada sensor codifica sus mediciones en un vector latente de 512 dimensiones y lo envía en 8 paquetes de 64 dimensiones. Una red compartida φ lee un paquete, la posición del sensor y el índice de la ranura que corresponde a ese segmento. Produce un mapa de contenido μ y otro de pesos positivos λ, cada uno con 256 canales en una cuadrícula fija de 8 × 8 para la tomografía fotoacústica y de 7 × 7 para la imagen sísmica. Para el conjunto A de paquetes recibidos hasta el momento,

$$H_A = H_0 + \sum_{(j,s)\in A} \lambda_{j,s}\,\mu_{j,s}, \qquad P_A = P_0 + \sum_{(j,s)\in A} \lambda_{j,s}, \qquad \hat{x}_A = \rho\left(H_A / P_A,\; P_A\right),$$

y un renderizador compartido ρ reconstruye una imagen a partir de ambos lienzos cada vez que se solicita. En el caso sísmico, ρ también lee un mapa de 3 × 7 × 7 que indica qué celdas cubren los paquetes recibidos. Incorporar un paquete requiere una evaluación de φ y una suma. Para retirarlo basta una resta. Los parámetros de φ y ρ son independientes del número de sensores.

<img src="docs/media/architecture.png" width="100%" alt="El codificador de cada sensor produce 8 segmentos de 64 dimensiones. La red compartida φ usa cada segmento, su sensor y su ranura para generar un mapa de contenido ponderado λμ sobre una cuadrícula de 8 × 8. El lienzo H acumula los productos λμ y el lienzo P, los pesos λ. Cada vez que llega un paquete, un renderizador compartido ρ puede reconstruir una imagen de 256 × 256 a partir de ambos lienzos.">

El código toma como entrada los vectores latentes de los sensores. En [`examples/`](examples) están los vectores de las diez muestras de la demo. Los pesos de fusión `anytime-canvas-pat.pt` y `anytime-canvas-fwi.pt` se encuentran en la [versión v1.0](https://github.com/TheYuchen/anytime-canvas/releases/tag/v1.0). Los valores de comprobación figuran en la [ficha de los modelos](docs/checkpoints.md#weights).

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

## Cómo retirar un paquete erróneo

<img src="docs/media/revoke_paper.gif" width="100%" alt="En una sesión fotoacústica, el paquete 42 lleva datos de otra muestra y aparece una línea falsa por encima de la línea real de la piel. La PSNR es de 24.3 dB. Tras recibir otros 8 paquetes, la línea persiste y la PSNR es de 24.5 dB. Al restar la contribución del paquete erróneo, la línea desaparece y la PSNR vuelve a 31.5 dB. A continuación se reenvía el paquete correcto.">

El paquete 42 lleva datos de otra muestra de prueba correspondientes al mismo sensor y a la misma ranura. Aparece un artefacto en una zona vacía de la imagen. Aunque llegan otros 8 paquetes, la contribución errónea sigue en la suma. Como los demás términos no dependen de ese paquete, al restar su contribución recuperamos la imagen que producen los demás paquetes por sí solos. En la escala [0, 1], la diferencia máxima por píxel frente a la imagen que se habría obtenido sin ese paquete es de 2.3 × 10⁻⁶. Al retransmitir el paquete correcto, la secuencia termina con la misma imagen que una recepción sin errores.

## Resultados

Con un paquete por sensor (un octavo de los datos), el lienzo aditivo alcanza 30.9 dB en el conjunto de prueba de tomografía fotoacústica. Los dos modelos de atención, con todos los paquetes, alcanzan 29.7 y 29.0 dB. Para las imágenes sísmicas, con la misma fracción de datos, el lienzo obtiene 27.4 dB y el modelo de atención entrenado con datos completos, 16.8 dB. Los valores para un octavo de los datos proceden de las curvas de llegada del artículo, que se pueden reproducir con `python -m anytime.reference`. La tabla muestra los resultados con todos los paquetes y con una pérdida del 50%.

<img src="docs/media/ring_fwi.gif" width="100%" alt="Sesión de imagen sísmica en el mismo canal simulado. Los 5 grupos de geófonos situados sobre el perfil de velocidades envían 8 paquetes cada uno. A los 4.1 segundos han llegado 4 de los 40 paquetes y la PSNR es de 27.5 dB. El último paquete llega a los 66.4 segundos.">

La tabla muestra la PSNR (dB) en los conjuntos de prueba completos, con 6,000 muestras sísmicas de OpenFWI CurveVel-A y 5,000 muestras fotoacústicas de cilindros simulados de OADAT. Las pérdidas de paquetes son independientes. Ambos modelos de atención combinan los paquetes de forma conjunta. Uno se entrenó con datos completos y el otro con la misma distribución de llegadas parciales que el lienzo.

| | | Atención (datos completos) | Atención (llegadas parciales) | Lienzo aditivo |
|---|---|---:|---:|---:|
| Sísmica | Todos los paquetes | 27.79 | 28.07 | 28.08 |
| | 50% de pérdida | 16.71 | 27.14 | 27.69 |
| Fotoacústica | Todos los paquetes | 29.69 | 28.99 | 31.91 |
| | 50% de pérdida | 24.32 | 28.86 | 31.52 |
| Tamaño del estado de fusión con N sensores | | ∝ N | ∝ N | Constante |
| Revocación en O(1) | | No | No | Sí |

El estado de fusión del lienzo (H_A, P_A) tiene un tamaño fijo. Para retirar un paquete por su sensor y su ranura, la implementación también guarda en caché la contribución de cada paquete activo. La caché crece con el número de paquetes activos. El artículo incluye los estudios de ablación, los cortes que afectan a grupos de sensores, el ruido de medición y la regla de parada. El comando `python -m anytime.reference` genera las dos tablas y las curvas de llegada a partir de las puntuaciones de [`reference/`](reference).

## Prueba la demo

La [demo interactiva](https://theyuchen.github.io/anytime-canvas/?lang=es) reproduce secuencias ya calculadas para seis muestras de prueba fotoacústicas y cuatro sísmicas. Puedes moverte por la línea de tiempo, silenciar sensores o grupos de geófonos, comparar los decodificadores de atención con los mismos paquetes, ver dónde contribuye cada paquete en el lienzo y retirar un paquete erróneo. Cada estado de la reproducción tiene su propio enlace. El botón «Copiar como Python» copia unas líneas de código que permiten reproducir la imagen en pantalla con los pesos publicados y los vectores latentes de [`examples/`](examples). En la página web también puedes descargar el modelo del lienzo y ejecutarlo en el navegador para activar o desactivar paquetes individuales. Tus acciones se procesan en el dispositivo y no se envían a ningún servidor. Para ver la reproducción en local, ejecuta `python -m http.server` en `docs/` y abre `localhost:8000`.

## Instalación

```bash
pip install -e .                    # NumPy and matplotlib only
python scripts/verify_algebra.py    # order independence and exact revocation, on random payloads
python -m anytime.reference         # tables and curves from reference/

pip install -e ".[inference]"       # adds PyTorch for the canvas models
```

Consulta la [ficha de los modelos](docs/checkpoints.md), la [preparación de los datos](docs/data.md) y el [protocolo de evaluación](docs/evaluation.md). Esta versión no incluye el código de entrenamiento. En cada paso se supervisa el lienzo con el conjunto completo de paquetes y con dos conjuntos parciales. Para obtener cada conjunto parcial se toma un prefijo de longitud aleatoria por sensor o se conserva cada paquete de forma independiente con una probabilidad entre 0.3 y 0.8. Véase la sección 4 del artículo.

## Cómo citar

```bibtex
@inproceedings{yuan2027reconstruct,
  title     = {Reconstruct as It Arrives: Additive Fusion for Anytime Tomographic Imaging},
  author    = {Yuan, Yuchen and Wu, Hanhan and Yang, Lei},
  booktitle = {Proceedings of the AAAI Conference on Artificial Intelligence},
  year      = {2027}
}
```

## Licencia

El código se distribuye bajo la licencia MIT. Los datos de ejemplo de `examples/` y `docs/data/` proceden de OADAT (CC BY-NC 4.0) y OpenFWI (CC BY-NC-SA 4.0) y conservan sus respectivas licencias. Consulta [`examples/LICENSE`](examples/LICENSE) y [`docs/data/LICENSE`](docs/data/LICENSE). Los avisos de terceros figuran en [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md).

Este trabajo recibió financiación parcial de la National Science Foundation (proyecto 2513431) y de la Commonwealth Cyber Initiative (CCI, subvención HS-2Q26-046). La [Office of Research Computing de George Mason University](https://orc.gmu.edu) aportó recursos de cómputo financiados en parte por la National Science Foundation (proyecto 2018631).
