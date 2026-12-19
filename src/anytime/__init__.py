"""Additive fusion for anytime tomography."""


def load_model(domain, weights, *, device="cpu"):
    """Load a local PAT or FWI canvas checkpoint for inference from latents."""
    from .weights import load

    return load(domain, weights, device)
