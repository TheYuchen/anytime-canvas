"""Test the streaming state on random payloads with no weights or sensor files."""

import numpy as np

from anytime.state import State, Stream, footprint


def check(nodes, grid):
    rng = np.random.default_rng(7)
    shape = (1, 256, grid, grid)
    # A deterministic projection isolates the accumulator from learned networks.
    basis = rng.standard_normal(shape)

    def project(j, s, payload):
        weight = np.abs(basis) * (1 + payload[0] ** 2)
        delta = weight * np.tanh(basis * payload[1] + payload.mean())
        return delta, weight, footprint(j, s) if grid == 7 else None

    def start():
        state = State(
            np.zeros(shape), np.ones(shape), np.zeros((3, 7, 7)) if grid == 7 else None
        )
        return Stream(nodes, state, project, lambda x: x.H / x.P)

    packets = [(j, s, rng.standard_normal(64)) for j in range(nodes) for s in range(8)]
    first, second = start(), start()
    for p in packets:
        first.absorb(*p)
    rng.shuffle(packets)
    for p in packets:
        second.absorb(*p)

    def compare():
        for k in ("H", "P", "coverage"):
            if getattr(first.state, k) is not None:
                np.testing.assert_allclose(
                    getattr(first.state, k), getattr(second.state, k), rtol=1e-11, atol=1e-10
                )
        np.testing.assert_allclose(first.render(), second.render(), rtol=1e-11, atol=1e-10)

    compare()
    if grid == 7:
        np.testing.assert_allclose(first.state.coverage, 1.0)
    j, s, payload = packets[0]
    first.revoke(j, s)
    first.absorb(j, s, -payload)
    if np.allclose(first.render(), second.render()):
        raise AssertionError("Corrupted payload had no effect")
    first.revoke(j, s)
    second.revoke(j, s)
    compare()
    first.absorb(j, s, payload)
    second.absorb(j, s, payload)
    compare()
    print(f"{nodes:2} nodes   {len(first):3} packets   {first.state.size:,} fusion scalars")
    return first.state.size


if __name__ == "__main__":
    sizes = [check(n, 8) for n in (4, 16, 32)]
    if sizes != [32768] * 3 or check(5, 7) != 25235:
        raise AssertionError("Unexpected fusion state size")
    print("Permutation, revocation and retransmission checks passed.")
