"""Per-packet contributions and the two image-aligned renderers."""

import math

import torch
from torch import nn
from torch.nn import functional as F

from ..state import State, Stream, footprint

GRIDS = {"pat": 8, "fwi": 7}
NODES = {"pat": 16, "fwi": 5}


class NodePosition(nn.Module):
    def __init__(self, dim=512, max_splits=128):
        super().__init__()
        phase = torch.arange(max_splits)[:, None] * torch.exp(
            torch.arange(0, dim, 2).float() * (-math.log(10000.0) / dim)
        )
        self.register_buffer("pe", torch.stack((phase.sin(), phase.cos()), dim=-1).flatten(1))

    def forward(self, nodes):
        return self.pe[nodes]


class PacketFeatures(nn.Module):
    def __init__(self, adapter=128, hidden=768):
        super().__init__()
        self.in_proj = nn.Linear(64, 512)
        self.slice_emb = nn.Parameter(torch.zeros(8, 512))
        self.adapter = nn.Sequential(
            nn.Linear(512, adapter), nn.GELU(), nn.Linear(adapter, 512)
        )
        self.fuse = nn.Sequential(
            nn.Linear(1024, hidden),
            nn.LayerNorm(hidden),
            nn.GELU(),
            nn.Linear(hidden, 512),
            nn.LayerNorm(512),
            nn.GELU(),
        )

    def forward(self, payload, position, slot):
        h = self.in_proj(payload) + self.slice_emb[slot]
        return self.fuse(torch.cat((h + self.adapter(h), position), -1))


class Contribution(PacketFeatures):
    """Map one slice and its address to a content increment and a weight."""

    def __init__(self, grid):
        super().__init__()
        self.to_spatial = nn.Sequential(nn.Linear(512, 512 * 3 * 3), nn.GELU())
        self.refine = nn.Sequential(
            nn.Upsample(size=(grid, grid), mode="bilinear", align_corners=False),
            nn.Conv2d(512, 256, 3, padding=1),
            nn.GroupNorm(32, 256),
            nn.GELU(),
            nn.Conv2d(256, 256, 3, padding=1),
            nn.GroupNorm(32, 256),
            nn.GELU(),
        )
        self.mu_head = nn.Conv2d(256, 256, 1)
        self.lambda_head = nn.Conv2d(256, 256, 1)
        self.mu_gamma = nn.Parameter(torch.zeros(8, 256, 1, 1))

    def forward(self, payload, position, slot):
        h = super().forward(payload, position, slot)
        field = self.refine(self.to_spatial(h).reshape(-1, 512, 3, 3))
        content = self.mu_head(field).tanh() * self.mu_gamma[slot]
        weight = F.softplus(self.lambda_head(field))
        return weight * content, weight


class SpatialAttention(nn.Module):
    def __init__(self, channels, grid, layers, hidden):
        super().__init__()
        self.pos = nn.Parameter(torch.randn(1, grid**2, channels) * 0.02)
        layer = nn.TransformerEncoderLayer(
            channels, 8, hidden, batch_first=True, norm_first=True
        )
        self.encoder = nn.TransformerEncoder(layer, layers, enable_nested_tensor=False)

    def forward(self, x):
        tokens = x.flatten(2).transpose(1, 2) + self.pos
        return self.encoder(tokens).transpose(1, 2).reshape_as(x)


def upsample(inputs, outputs, groups):
    return nn.Sequential(
        nn.Conv2d(inputs, 4 * outputs, 3, padding=1),
        nn.PixelShuffle(2),
        nn.GroupNorm(groups, outputs),
        nn.GELU(),
    )


def skip(x, raw, projection):
    resized = F.interpolate(raw, size=x.shape[-2:], mode="bilinear", align_corners=False)
    return torch.cat((x, projection(resized)), 1)


class Renderer(nn.Module):
    def __init__(self, domain):
        super().__init__()
        self.pat = domain == "pat"
        grid = GRIDS[domain]
        inputs = 512 if self.pat else 515
        self.in_proj = nn.Conv2d(inputs, 512, 1)
        self.canvas_sa = SpatialAttention(512, grid, 6, 2048)
        self.up1 = nn.Sequential(
            nn.Upsample(scale_factor=2, mode="bilinear", align_corners=False),
            nn.Conv2d(512, 384, 3, padding=1),
            nn.GroupNorm(32, 384),
            nn.GELU(),
        )
        if self.pat:
            self.skip16 = nn.Conv2d(inputs, 32, 1)
            self.skip32 = nn.Conv2d(inputs, 16, 1)
            self.sa16 = SpatialAttention(384, 16, 1, 1024)
            self.up2 = upsample(416, 256, 32)
            self.up3 = upsample(272, 128, 32)
            self.up4 = upsample(128, 64, 16)
            self.up5 = upsample(64, 32, 8)
            self.head = nn.Sequential(
                nn.Conv2d(32, 16, 3, padding=1),
                nn.GroupNorm(4, 16),
                nn.GELU(),
                nn.Conv2d(16, 1, 1),
                nn.Tanh(),
            )
        else:
            self.skip14 = nn.Conv2d(inputs, 32, 1)
            self.skip28 = nn.Conv2d(inputs, 16, 1)
            self.sa14 = SpatialAttention(384, 14, 1, 1024)
            self.up2 = upsample(416, 128, 32)
            self.up3 = upsample(144, 64, 16)
            self.up4 = nn.Sequential(
                nn.Upsample(scale_factor=1.25, mode="bilinear", align_corners=False),
                nn.Conv2d(64, 64, 3, padding=1),
                nn.GroupNorm(16, 64),
                nn.GELU(),
            )
            self.head = nn.Sequential(
                nn.Conv2d(64, 32, 3, padding=1),
                nn.GroupNorm(8, 32),
                nn.GELU(),
                nn.Conv2d(32, 16, 3, padding=1),
                nn.GroupNorm(4, 16),
                nn.GELU(),
                nn.Conv2d(16, 1, 1),
                nn.Tanh(),
            )

    def forward(self, mean, precision, coverage=None):
        parts = [mean, precision]
        if not self.pat:
            parts.append(coverage.expand(mean.shape[0], -1, -1, -1))
        raw = torch.cat(parts, 1)
        x = self.up1(self.canvas_sa(self.in_proj(raw)))
        if self.pat:
            x = self.up2(skip(self.sa16(x), raw, self.skip16))
            x = self.up3(skip(x, raw, self.skip32))
            return self.head(self.up5(self.up4(x)))
        x = self.up2(skip(self.sa14(x), raw, self.skip14))
        x = self.up3(skip(x, raw, self.skip28))
        return self.head(self.up4(x))


def coverage_map(arrivals, like):
    coverage = like.new_zeros((3, 7, 7))
    for node, slots in enumerate(arrivals):
        for slot in slots:
            coverage += like.new_tensor(footprint(node, slot))
    return coverage.clamp_max(1)


def by_slot(latents, arrivals, positions):
    """Group equal slot numbers so a batch can share a single projection."""
    b = latents.shape[0]
    for slot in range(8):
        nodes = [j for j, slots in enumerate(arrivals) if slot in slots]
        if nodes:
            payload = latents[:, nodes, 64 * slot : 64 * (slot + 1)].reshape(-1, 64)
            pos = positions[nodes].expand(b, -1, -1).reshape(-1, 512)
            yield slot, payload, pos


def unit_image(output):
    return (output / 2 + 0.5).clamp(0, 1)


class Canvas(nn.Module):
    """Batch construction and streaming share the same learned prior and readout."""

    def __init__(self, domain):
        super().__init__()
        self.domain = domain
        self.nodes = NODES[domain]
        self.grid = GRIDS[domain]
        self.split_pos_embed = NodePosition()
        self.phi = Contribution(self.grid)
        self.H0 = nn.Parameter(torch.zeros(1, 256, self.grid, self.grid))
        self.P0_logit = nn.Parameter(torch.zeros_like(self.H0))
        self.rho = Renderer(domain)

    def P0(self):
        return F.softplus(self.P0_logit) + 0.05

    def initial(self, batch):
        coverage = self.H0.new_zeros((3, 7, 7)) if self.domain == "fwi" else None
        return State(
            self.H0.expand(batch, -1, -1, -1).clone(),
            self.P0().expand(batch, -1, -1, -1).clone(),
            coverage,
        )

    def build(self, latents, arrivals):
        b = latents.shape[0]
        state = self.initial(b)
        for slot, payload, pos in by_slot(latents, arrivals, self.split_pos_embed.pe):
            delta, weight = self.phi(payload, pos, slot)
            shape = (b, -1, 256, self.grid, self.grid)
            state.H = state.H + delta.reshape(shape).sum(1)
            state.P = state.P + weight.reshape(shape).sum(1)
        if self.domain == "fwi":
            state.coverage = coverage_map(arrivals, latents)
        return state

    def render(self, H, P, coverage=None):
        return self.rho(H / P, P, coverage)

    def forward(self, latents, arrivals):
        state = self.build(latents, arrivals)
        return self.render(state.H, state.P, state.coverage)

    @torch.no_grad()
    def stream(self, batch_size=1):
        @torch.no_grad()
        def contribute(node, slot, payload):
            if payload.shape != (batch_size, 64):
                raise ValueError(f"Expected a [{batch_size}, 64] payload")
            pos = self.split_pos_embed.pe[node].expand(batch_size, -1)
            delta, weight = self.phi(payload.to(pos), pos, slot)
            area = pos.new_tensor(footprint(node, slot)) if self.domain == "fwi" else None
            return delta, weight, area

        @torch.no_grad()
        def readout(state):
            cov = None if state.coverage is None else state.coverage.clamp(0, 1)
            return unit_image(self.render(state.H, state.P, cov))

        return Stream(self.nodes, self.initial(batch_size), contribute, readout)
