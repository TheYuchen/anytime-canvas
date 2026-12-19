"""Packet bookkeeping and additive state. Works with NumPy arrays or torch tensors."""

from dataclasses import dataclass


@dataclass
class State:
    H: object
    P: object
    coverage: object = None

    @property
    def size(self):
        """Number of fusion scalars per image, excluding the optional undo log."""
        from math import prod

        return 2 * prod(self.H.shape[1:]) + (0 if self.coverage is None else 147)

    def update(self, delta, weight, footprint=None, sign=1):
        self.H += sign * delta
        self.P += sign * weight
        if self.coverage is not None:
            self.coverage += sign * footprint


def check_packet(node, slot, nodes):
    if not (
        isinstance(node, int) and isinstance(slot, int) and 0 <= node < nodes and 0 <= slot < 8
    ):
        raise ValueError(f"Expected node in [0, {nodes}) and slot in [0, 8)")


def footprint(node, slot):
    """Fraction of each FWI column covered by one packet, in three bands."""
    check_packet(node, slot, 5)
    import numpy as np

    edges = np.arange(7) * 10
    overlap = np.minimum(edges + 10, 14 * (node + 1)) - np.maximum(edges, 14 * node)
    fraction = np.maximum(overlap, 0) / 10
    bands = np.array([1 / 8, (slot < 4) / 4, (slot >= 4) / 4])
    return np.broadcast_to(bands[:, None, None] * fraction, (3, 7, 7)).copy()


class Stream:
    """Keep one contribution per active packet so any packet can be revoked."""

    def __init__(self, nodes, state, contribute, readout):
        self.nodes = nodes
        self.state = state
        self._contribute = contribute
        self._readout = readout
        self._active = {}

    def absorb(self, node, slot, payload):
        check_packet(node, slot, self.nodes)
        key = node, slot
        if key in self._active:
            raise ValueError("Revoke this packet before replacing it")
        contribution = self._contribute(node, slot, payload)
        self.state.update(*contribution)
        self._active[key] = contribution

    def revoke(self, node, slot):
        check_packet(node, slot, self.nodes)
        key = node, slot
        if key not in self._active:
            raise KeyError(key)
        self.state.update(*self._active[key], sign=-1)
        del self._active[key]

    def render(self):
        return self._readout(self.state)

    def __len__(self):
        return len(self._active)
