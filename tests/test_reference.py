"""Check the offline summary without loading PyTorch."""

import json
import unittest
from pathlib import Path

from anytime.reference import tables

ROOT = Path(__file__).resolve().parents[1] / "reference"


def read(name):
    return json.loads((ROOT / name).read_text())


class ReferenceTests(unittest.TestCase):
    def test_table_values(self):
        scores = read("table1.json")
        self.assertEqual(set(scores), {"pat", "fwi"})
        for domain, methods in scores.items():
            self.assertEqual(set(methods), {"canvas", "flat", "linattn", "batch", "subset"})
            metrics = {"full", "loss30", "loss40", "loss50"}
            if domain == "pat":
                metrics.add("lpips")
            for record in methods.values():
                self.assertEqual(set(record), metrics)
                self.assertTrue(all(isinstance(v, float) for v in record.values()))

    def test_printed_rows(self):
        report = tables(read("table1.json"), read("table2.json"))
        rows = [" ".join(line.split()) for line in report.splitlines()]
        self.assertIn("FWI 50% loss 16.71 27.14 27.69 26.07 25.47", rows)
        self.assertIn("PAT LPIPS 0.1065 0.1172 0.0870 0.2121 0.1553", rows)
        self.assertIn("Contiguous 22.48 24.30 29.44 27.58", rows)

    def test_packet_grids(self):
        curves = read("curves.json")
        for domain, stride, end in (("fwi", 64, 2560), ("pat", 256, 8192)):
            for series in curves[domain].values():
                self.assertEqual(
                    sorted(map(int, series["arrival"])), list(range(stride, end + 1, stride))
                )
                self.assertEqual(sorted(map(int, series["loss"])), list(range(0, 61, 10)))
        self.assertAlmostEqual(curves["pat"]["canvas"]["arrival"]["1024"], 30.86, places=2)
        self.assertAlmostEqual(curves["fwi"]["canvas"]["arrival"]["128"], 24.20, places=2)
