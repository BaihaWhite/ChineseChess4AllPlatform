"""Pluggable Xiangqi SI Neural Architecture (PyTorch 2.x).

Enforces the unified tensor contract across ALL backbones so ONNX export and Rust `xiangqi-si`
inference never change when swapping architectures:

    Input : x          [B, C, 10, 9]
    Output: policy     [B, 90, 90]  (factorized from-sq -> to-sq logits; mask illegal -> -inf)
            wdl        [B, 3]       (Red win / Draw / Red loss logits)
            aux        dict         (moves_left, material_diff — training only)
"""

from __future__ import annotations

from dataclasses import dataclass
import math
import torch
import torch.nn as nn
import torch.nn.functional as F


class RMSNorm(nn.Module):
    def __init__(self, dim: int, eps: float = 1e-6):
        super().__init__()
        self.eps = eps
        self.weight = nn.Parameter(torch.ones(dim))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        norm = x.pow(2).mean(dim=-1, keepdim=True).add(self.eps).rsqrt()
        return x * norm * self.weight


class SwiGLU(nn.Module):
    def __init__(self, dim: int, hidden_dim: int):
        super().__init__()
        self.w12 = nn.Linear(dim, hidden_dim * 2, bias=False)
        self.w3 = nn.Linear(hidden_dim, dim, bias=False)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        a, b = self.w12(x).chunk(2, dim=-1)
        return self.w3(F.silu(a) * b)


class Relative2DAttention(nn.Module):
    """Multi-head self-attention with 2D (delta_row, delta_col) relative positional bias for 10x9 boards."""

    def __init__(self, d_model: int, num_heads: int):
        super().__init__()
        assert d_model % num_heads == 0
        self.num_heads = num_heads
        self.head_dim = d_model // num_heads
        self.qkv = nn.Linear(d_model, d_model * 3, bias=False)
        self.proj = nn.Linear(d_model, d_model, bias=False)

        # Relative offsets: dr in [-9..9] (19), dc in [-8..8] (17) -> 323 buckets
        self.rel_bias_table = nn.Parameter(torch.zeros(num_heads, 19 * 17))
        coords = torch.stack(
            torch.meshgrid(torch.arange(10), torch.arange(9), indexing="ij"), dim=-1
        ).reshape(90, 2)
        rel = coords[:, None, :] - coords[None, :, :]  # [90, 90, 2]
        rel_idx = (rel[..., 0] + 9) * 17 + (rel[..., 1] + 8)
        self.register_buffer("rel_idx", rel_idx.long(), persistent=False)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        b, n, d = x.shape
        qkv = self.qkv(x).reshape(b, n, 3, self.num_heads, self.head_dim)
        q, k, v = qkv.unbind(dim=2)
        q = q.transpose(1, 2)  # [B, H, 90, Dh]
        k = k.transpose(1, 2)
        v = v.transpose(1, 2)

        bias = self.rel_bias_table[:, self.rel_idx]  # [H, 90, 90]
        out = F.scaled_dot_product_attention(q, k, v, attn_mask=bias.unsqueeze(0))
        out = out.transpose(1, 2).reshape(b, n, d)
        return self.proj(out)


class Transformer2DBackbone(nn.Module):
    """Pure dense 90-Token Encoder Transformer (Pre-LN RMSNorm + SwiGLU + 2D Relative Bias)."""

    def __init__(self, in_channels: int, d_model: int = 384, num_layers: int = 12, num_heads: int = 12, ffn_mult: float = 2.667):
        super().__init__()
        self.out_dim = d_model
        self.stem = nn.Linear(in_channels, d_model)
        self.pos_embed = nn.Parameter(torch.randn(1, 90, d_model) * 0.02)
        hidden = int(math.ceil(d_model * ffn_mult / 64.0) * 64)
        self.blocks = nn.ModuleList(
            [
                nn.ModuleDict(
                    {
                        "norm1": RMSNorm(d_model),
                        "attn": Relative2DAttention(d_model, num_heads),
                        "norm2": RMSNorm(d_model),
                        "ffn": SwiGLU(d_model, hidden),
                    }
                )
                for _ in range(num_layers)
            ]
        )
        self.final_norm = RMSNorm(d_model)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        # [B, C, 10, 9] -> [B, 90, C]
        tokens = x.flatten(2).transpose(1, 2)
        h = self.stem(tokens) + self.pos_embed
        for blk in self.blocks:
            h = h + blk["attn"](blk["norm1"](h))
            h = h + blk["ffn"](blk["norm2"](h))
        return self.final_norm(h)  # [B, 90, D]


class GlobalPoolResBlock(nn.Module):
    """KataGo-style residual block with optional global mean+max pooling bias injection."""

    def __init__(self, channels: int, use_global_pool: bool = False):
        super().__init__()
        self.use_global_pool = use_global_pool
        self.norm1 = nn.BatchNorm2d(channels)
        self.conv1 = nn.Conv2d(channels, channels, kernel_size=3, padding=1, bias=False)
        self.norm2 = nn.BatchNorm2d(channels)
        self.conv2 = nn.Conv2d(channels, channels, kernel_size=3, padding=1, bias=False)
        if use_global_pool:
            self.gp_fc = nn.Linear(channels * 2, channels)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        h = self.conv1(F.silu(self.norm1(x)))
        if self.use_global_pool:
            mean_pool = h.mean(dim=(2, 3))
            max_pool = h.amax(dim=(2, 3))
            g = self.gp_fc(torch.cat([mean_pool, max_pool], dim=-1))
            h = h + g[:, :, None, None]
        h = self.conv2(F.silu(self.norm2(h)))
        return x + h


class ResNetGPBackbone(nn.Module):
    """KataGo-style Conv ResNet + Global Pooling backbone matching the exact [B, 90, D] output."""

    def __init__(self, in_channels: int, channels: int = 256, num_blocks: int = 18, global_pool_every: int = 3):
        super().__init__()
        self.out_dim = channels
        self.stem = nn.Conv2d(in_channels, channels, kernel_size=3, padding=1, bias=False)
        self.blocks = nn.ModuleList(
            [
                GlobalPoolResBlock(channels, use_global_pool=((i + 1) % global_pool_every == 0))
                for i in range(num_blocks)
            ]
        )
        self.final_norm = nn.BatchNorm2d(channels)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        h = self.stem(x)
        for blk in self.blocks:
            h = blk(h)
        h = F.silu(self.final_norm(h))
        return h.flatten(2).transpose(1, 2)  # [B, 90, C]


@dataclass
class XiangqiNetConfig:
    backbone: str = "transformer_2d"  # "transformer_2d" | "resnet_gp"
    in_channels: int = 144
    d_model: int = 384
    num_layers: int = 12
    num_heads: int = 12
    channels: int = 256
    num_blocks: int = 18
    global_pool_every: int = 3
    policy_dim: int = 96
    value_dim: int = 128


class XiangqiSINet(nn.Module):
    """Unified multi-task Xiangqi network with pluggable backbone."""

    def __init__(self, cfg: XiangqiNetConfig):
        super().__init__()
        if cfg.backbone == "transformer_2d":
            self.backbone = Transformer2DBackbone(
                in_channels=cfg.in_channels,
                d_model=cfg.d_model,
                num_layers=cfg.num_layers,
                num_heads=cfg.num_heads,
            )
        elif cfg.backbone == "resnet_gp":
            self.backbone = ResNetGPBackbone(
                in_channels=cfg.in_channels,
                channels=cfg.channels,
                num_blocks=cfg.num_blocks,
                global_pool_every=cfg.global_pool_every,
            )
        else:
            raise ValueError(f"Unsupported backbone: {cfg.backbone}")

        dim = self.backbone.out_dim
        self.policy_q = nn.Linear(dim, cfg.policy_dim, bias=False)
        self.policy_k = nn.Linear(dim, cfg.policy_dim, bias=False)
        self.policy_scale = cfg.policy_dim ** -0.5

        self.value_head = nn.Sequential(
            nn.Linear(dim * 2, cfg.value_dim),
            nn.SiLU(),
            nn.Linear(cfg.value_dim, 3),  # [red_win, draw, black_win]
        )
        self.aux_head = nn.Sequential(
            nn.Linear(dim * 2, cfg.value_dim),
            nn.SiLU(),
            nn.Linear(cfg.value_dim, 2),  # [moves_left, material_diff]
        )

    def forward(
        self, x: torch.Tensor, return_aux: bool = False
    ) -> tuple[torch.Tensor, torch.Tensor] | tuple[torch.Tensor, torch.Tensor, dict[str, torch.Tensor]]:
        tokens = self.backbone(x)  # [B, 90, D]
        q = self.policy_q(tokens)
        k = self.policy_k(tokens)
        policy_logits = torch.matmul(q, k.transpose(-1, -2)) * self.policy_scale  # [B, 90, 90]

        pooled = torch.cat([tokens.mean(dim=1), tokens.amax(dim=1)], dim=-1)
        wdl_logits = self.value_head(pooled)  # [B, 3]

        if not return_aux:
            return policy_logits, wdl_logits
        aux_raw = self.aux_head(pooled)
        return policy_logits, wdl_logits, {
            "moves_left": aux_raw[:, 0],
            "material_diff": aux_raw[:, 1],
        }
