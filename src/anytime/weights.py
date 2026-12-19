"""Load tensor-only fusion weights and expose batch and streaming readouts."""

from collections.abc import Mapping

import torch
from torch import nn

from .models.canvas import NODES, Canvas, unit_image
from .state import check_packet


class Reconstructor(nn.Module):
    def __init__(self, domain):
        super().__init__()
        self.domain = domain
        self.nodes = NODES[domain]
        self.decoder = Canvas(domain)

    def build(self, latents, arrivals=None):
        """Accumulate a shared set of addresses for a batch of node latents."""
        if latents.shape[1:] != (self.nodes, 512):
            raise ValueError(f"Expected [batch, {self.nodes}, 512]")
        if arrivals is None:
            arrivals = [range(8)] * self.nodes
        if len(arrivals) != self.nodes:
            raise ValueError("Supply one collection of slots per node")
        for node, slots in enumerate(arrivals):
            if len(set(slots)) != len(slots):
                raise ValueError("Duplicate slot")
            for slot in slots:
                check_packet(node, slot, self.nodes)
        return self.decoder.build(latents.to(self.decoder.H0), arrivals)

    def stream(self, batch_size=1):
        """Open an empty stream. Every payload has shape [batch_size, 64]."""
        if batch_size < 1:
            raise ValueError("Expected a positive batch size")
        return self.decoder.stream(batch_size)

    def render(self, state):
        """Read a batch of unit-scale images from a canvas state."""
        coverage = None if state.coverage is None else state.coverage.clamp(0, 1)
        return unit_image(self.decoder.render(state.H, state.P, coverage))

    def decode(self, latents, arrivals=None):
        """Render from a [batch, nodes, 512] tensor, with all slots present by default."""
        return self.render(self.build(latents, arrivals))

    def forward(self, latents, arrivals=None):
        return self.decode(latents, arrivals)


def load(domain, weights, device):
    if domain not in NODES:
        raise ValueError("Expected pat or fwi")
    tensors = torch.load(weights, weights_only=True, map_location="cpu")
    if not isinstance(tensors, Mapping) or not all(
        isinstance(v, torch.Tensor) for v in tensors.values()
    ):
        raise ValueError("Expected a plain tensor state dictionary")
    model = Reconstructor(domain)
    model.load_state_dict(tensors, strict=True)
    return model.to(device).eval().requires_grad_(False)
