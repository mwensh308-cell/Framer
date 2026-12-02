"""Load config.yaml (tool defaults) and merge a project config.yaml on top."""
import copy
from pathlib import Path

import yaml

TOOL_DIR = Path(__file__).resolve().parent.parent

FORMATS = {
    "landscape": {"w": 1920, "h": 1080, "tag": "16x9"},
    "vertical": {"w": 1080, "h": 1920, "tag": "9x16"},
}


class Cfg(dict):
    """dict with attribute access: cfg.captions.font"""

    def __getattr__(self, key):
        try:
            return self[key]
        except KeyError as e:
            raise AttributeError(key) from e


def _wrap(obj):
    if isinstance(obj, dict):
        return Cfg({k: _wrap(v) for k, v in obj.items()})
    if isinstance(obj, list):
        return [_wrap(v) for v in obj]
    return obj


def _merge(base, over):
    out = copy.deepcopy(base)
    for k, v in (over or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _merge(out[k], v)
        else:
            out[k] = v
    return out


def load(project_dir: Path, config_path: Path | None = None) -> Cfg:
    with open(TOOL_DIR / "config.yaml", encoding="utf-8") as f:
        data = yaml.safe_load(f) or {}
    candidates = [config_path] if config_path else [project_dir / "config.yaml"]
    for c in candidates:
        if c and c.exists() and c.resolve() != (TOOL_DIR / "config.yaml").resolve():
            with open(c, encoding="utf-8") as f:
                data = _merge(data, yaml.safe_load(f) or {})
    cfg = _wrap(data)
    cfg["project_dir"] = project_dir
    for fmt in cfg.output.formats:
        if fmt not in FORMATS:
            raise ValueError(f"unknown format '{fmt}' in output.formats (use landscape / vertical)")
    return cfg


def resolve(cfg: Cfg, rel: str, must_exist=False) -> Path | None:
    """Resolve a path from the project folder, falling back to the tool folder."""
    if not rel:
        return None
    p = Path(rel)
    if p.is_absolute():
        return p if (p.exists() or not must_exist) else None
    for base in (cfg.project_dir, TOOL_DIR):
        if (base / p).exists():
            return base / p
    return None if must_exist else cfg.project_dir / p
