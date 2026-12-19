"""Stage one checksummed Pages bundle. Only regular files from one domain are accepted."""

import base64
import hashlib
import json
import re
import shutil
import sys
import tarfile
import tempfile
from pathlib import Path
from urllib.request import urlopen

MODEL = r"(?:assets\.json|native\.json|LICENSE|prior\.bin|positions\.bin|(?:phi|rho)(?:16)?\.(?:onnx|f16)|[0-9]+\.(?:z|packets16|packets32))"
ORT_VERSION = "1.31.1"
ORT_SHA512 = "5GeH+bWQ+HxM10z7erGlsWqryrwMbSvm/1tkIsKTT48g0fI19VXVVC435t4t7VsPdSQeS7NmuZPXrQ73k82URw=="
NOTICES = {
    "LICENSE": "2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c",
    "ThirdPartyNotices.txt": "143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3",
}


def download(url, output, algorithm, expected):
    h = hashlib.new(algorithm)
    with urlopen(url, timeout=90) as response, output.open("xb") as f:
        while data := response.read(1024 * 1024):
            h.update(data)
            f.write(data)
    if h.digest() != expected:
        raise ValueError("Unexpected dependency digest")


def runtime(dest):
    """Build the same-origin runtime from pinned upstream files."""
    dest.mkdir(parents=True, exist_ok=True)
    files = {"ort.webgpu.min.mjs", "ort.wasm.min.mjs"}
    files.update(
        f"ort-wasm-simd-threaded{tag}.{ext}"
        for tag in ("", ".jsep", ".jspi", ".asyncify")
        for ext in ("mjs", "wasm")
    )
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        base = Path(tmp)
        archive = base / "runtime.tgz"
        download(
            f"https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-{ORT_VERSION}.tgz",
            archive,
            "sha512",
            base64.b64decode(ORT_SHA512, validate=True),
        )
        target = base / "runtime"
        vendor = target / "vendor"
        vendor.mkdir(parents=True)
        with tarfile.open(archive, "r:gz") as bundle:
            for member in bundle:
                name = Path(member.name).name
                if (
                    member.isfile()
                    and name in files
                    and member.name == "package/dist/" + name
                ):
                    with (vendor / name).open("xb") as out:
                        shutil.copyfileobj(bundle.extractfile(member), out)
        if not all((vendor / name).is_file() for name in files):
            raise ValueError("Missing browser library")
        for name, h in NOTICES.items():
            download(
                f"https://raw.githubusercontent.com/microsoft/onnxruntime/v{ORT_VERSION}/{name}",
                vendor / name,
                "sha256",
                bytes.fromhex(h),
            )
        for name in ("engine.mjs", "worker.mjs"):
            shutil.copyfile(
                Path(__file__).resolve().parent / "pages_src" / name, target / name
            )
        target.rename(dest / "runtime")


def stage(archive, key, dest):
    if key not in ("pat", "fwi"):
        raise ValueError(key)
    dest.mkdir(parents=True, exist_ok=True)
    with (
        tempfile.TemporaryDirectory(dir=dest) as tmp,
        tarfile.open(archive, "r:gz") as bundle,
    ):
        target = Path(tmp) / key
        total = 0
        for member in bundle:
            total += member.size
            if (
                not member.isfile()
                or not re.fullmatch(MODEL, member.name)
                or total > 320 * 1024**2
            ):
                raise ValueError(member.name)
            file = target / member.name
            file.parent.mkdir(exist_ok=True, parents=True)
            with file.open("xb") as out:
                shutil.copyfileobj(bundle.extractfile(member), out)
        required = ["LICENSE", "assets.json", "prior.bin", "native.json"]
        if not all((target / file).is_file() for file in required):
            raise ValueError("Missing notice or manifest")
        metadata = json.loads((target / "assets.json").read_text())
        listing = metadata["files"]
        if metadata["domain"] != key or not any(n[0].isdigit() for n in listing):
            raise ValueError("Domain or samples missing")
        for name, item in listing.items():
            if (
                not re.fullmatch(MODEL, name)
                or (target / name).stat().st_size != item["bytes"]
            ):
                raise ValueError("Invalid model file")
        target.rename(dest / key)


def index(root):
    variants = {}
    for domain in ("pat", "fwi"):
        path = root / domain / "assets.json"
        if path.is_file():
            meta = json.loads(path.read_text())
            first = sum(
                v["bytes"] for name, v in meta["files"].items() if not name[0].isdigit()
            )
            sample = next(
                v["bytes"] for name, v in meta["files"].items() if name[0].isdigit()
            )
            variants[domain] = {
                "firstBytes": first + sample,
                "initBytes": first,
                "variant": meta["variant"],
                "bytes": sum(f["bytes"] for f in meta["files"].values()),
            }
    if variants:
        (root / "index.json").write_text(
            json.dumps({"version": "v1.0", "domains": variants})
        )


if __name__ == "__main__":
    if sys.argv[1] == "--runtime":
        runtime(Path(sys.argv[2]))
    elif sys.argv[1] == "--index":
        index(Path(sys.argv[2]))
    else:
        stage(sys.argv[1], sys.argv[2], Path(sys.argv[3]))
