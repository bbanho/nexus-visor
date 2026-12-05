"""
Matriz de Transcodificacao (M) — Orientada a Schemas Declarativos (JSON).

Hub canonico = Interactions API (formato mais generico).
A matriz define formato <-> hub lendo as especificacoes declaradas em format_schemas/<formato>.json.
MxN colapsa para M+N.

O arquivo JSON contem os mappings e symbols oficiais validados pelo upstream.
O codigo Python implementa unicamente os operadores funcionais de transformacao.

Cada entrada e uma 4-tupla bidirecional:
    (src_path, dst_path, transform_fwd, transform_inv)
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Callable, Optional


def _schema_dir() -> Path:
    for parent in Path(__file__).resolve().parents:
        candidate = parent / "format_schemas"
        if candidate.is_dir():
            return candidate
    raise FileNotFoundError("format_schemas/ nao encontrado a partir de transcode_ir")


@lru_cache(maxsize=None)
def _load_schema(fmt: str) -> dict[str, Any]:
    file_path = _schema_dir() / f"{fmt}.json"
    if not file_path.is_file():
        raise FileNotFoundError(f"Schema para o formato '{fmt}' nao encontrado em {file_path}")
    return json.loads(file_path.read_text(encoding="utf-8"))


def _symbols(fmt: str = "openai") -> dict[str, Any]:
    try:
        return _load_schema(fmt).get("symbols", {})
    except FileNotFoundError:
        return {}


# ── Helpers de transformacao de simbolo e dados (Operadores) ──────────────


def _role_fwd(role: str) -> str:
    return _symbols("openai").get("role_to_step", {}).get(role, "user_input")


def _role_inv(step_type: str) -> str:
    return _symbols("openai").get("step_to_role", {}).get(step_type, "user")


def _role_inv_gemini(step_type: str) -> str:
    return _symbols("gemini").get("step_to_role_gemini", {}).get(step_type, "user")


def _finish_to_step(fr: str) -> str:
    return _symbols("openai").get("finish_to_step", {}).get(fr, "model_output")


def _step_to_finish(st: str) -> str:
    return _symbols("openai").get("step_to_finish", {}).get(st, "stop")


def _gemini_finish_to_step(fr: str) -> str:
    return _symbols("gemini").get("gemini_finish_to_step", {}).get(fr, "model_output")


def _step_to_gemini_finish(st: str) -> str:
    if st == "model_output":
        return "STOP"
    return _symbols("gemini").get("step_to_gemini_finish", {}).get(st, "STOP")


def _text_blocks_to_str(blocks: Any) -> str:
    if isinstance(blocks, str):
        return blocks
    if isinstance(blocks, list):
        return "".join(
            b.get("text", "")
            for b in blocks
            if isinstance(b, dict) and b.get("type") == "text"
        )
    return ""


def _str_to_text_blocks(text: str) -> list[dict]:
    return [{"type": "text", "text": text}]


def _text_to_block(text: str) -> dict:
    """Um texto -> bloco de conteudo individual (type=text)."""
    return {"type": "text", "text": text}


def _block_to_text(block: Any) -> str:
    """Bloco de conteudo formato->hub (inverso de _text_to_block)."""
    if isinstance(block, dict):
        return block.get("text", "") if block.get("type") == "text" else ""
    if isinstance(block, str):
        return block
    return ""


def _tool_calls_to_steps(tcs: list[dict]) -> list[dict]:
    if not tcs:
        return []
    return [
        {
            "type": "function_call",
            "name": tc["function"]["name"],
            "arguments": tc["function"]["arguments"],
            "call_id": tc.get("id", ""),
        }
        for tc in tcs
    ]


def _steps_to_tool_calls(steps: list[dict]) -> list[dict]:
    if not steps:
        return []
    return [
        {
            "id": s.get("call_id", f"call_{i}"),
            "type": "function",
            "function": {
                "name": s.get("name", ""),
                "arguments": s.get("arguments", {}),
            },
        }
        for i, s in enumerate(steps)
        if s.get("type") == "function_call"
    ]


def _usage_openai_to_gemini(u: dict) -> dict:
    return {
        "promptTokenCount": u.get("prompt_tokens", 0),
        "candidatesTokenCount": u.get("completion_tokens", 0),
        "totalTokenCount": u.get("total_tokens", 0),
    }


def _usage_gemini_to_openai(um: dict) -> dict:
    return {
        "prompt_tokens": um.get("promptTokenCount", 0),
        "completion_tokens": um.get("candidatesTokenCount", 0),
        "total_tokens": um.get("totalTokenCount", 0),
    }


def _system_messages_to_instruction(msgs: list[dict]) -> dict:
    return {"parts": [{"text": m["content"]} for m in msgs if m.get("role") == "system"]}


def _instruction_to_system_messages(instr: dict) -> list[dict]:
    parts = instr.get("parts", []) if isinstance(instr, dict) else []
    return [
        {"role": "system", "content": p.get("text", "")}
        for p in parts
        if isinstance(p, dict) and p.get("text")
    ]


def _system_parts_to_instruction(parts: list[dict]) -> dict:
    return {"parts": [{"text": p.get("text", "")} for p in parts]}


def _instruction_to_system_parts(instr: dict) -> list[dict]:
    return [{"text": p.get("text", "")} for p in instr.get("parts", [])] if isinstance(instr, dict) else []


def _gemini_fc_to_step(fc: dict) -> dict:
    return {
        "type": "function_call",
        "name": fc.get("name", ""),
        "arguments": fc.get("args", {}),
    }


def _step_to_gemini_fc(step: dict) -> dict:
    return {"name": step.get("name", ""), "args": step.get("arguments", {})}


def _fcs_to_steps(fcs: Any) -> list[dict]:
    items = fcs if isinstance(fcs, list) else [fcs]
    return [_gemini_fc_to_step(fc) for fc in items if isinstance(fc, dict)]


# ── Registro de Transformadores Catalogados ──────────────────────────────

_TRANSFORMS: dict[str, Optional[Callable]] = {
    "identity": None,
    "role_to_step": _role_fwd,
    "step_to_role": _role_inv,
    "step_to_role_gemini": _role_inv_gemini,
    "finish_to_step": _finish_to_step,
    "step_to_finish": _step_to_finish,
    "gemini_finish_to_step": _gemini_finish_to_step,
    "step_to_gemini_finish": _step_to_gemini_finish,
    "text_to_block": _text_to_block,
    "block_to_text": _block_to_text,
    "text_to_blocks": _str_to_text_blocks,
    "text_blocks_to_str": _text_blocks_to_str,
    "tool_calls_to_steps": _tool_calls_to_steps,
    "steps_to_tool_calls": _steps_to_tool_calls,
    "usage_openai_to_gemini": _usage_openai_to_gemini,
    "usage_gemini_to_openai": _usage_gemini_to_openai,
    "system_to_instruction": _system_messages_to_instruction,
    "instruction_to_system": _instruction_to_system_messages,
    "system_parts_to_instruction": _system_parts_to_instruction,
    "instruction_to_system_parts": _instruction_to_system_parts,
    "gemini_fc_to_step": _gemini_fc_to_step,
    "step_to_gemini_fc": _step_to_gemini_fc,
    "fcs_to_steps": _fcs_to_steps,
}


# ── Aliases de nome de formato ───────────────────────────────────────────

_ALIASES = {
    "google": "gemini",
    "google_native": "gemini",
    "vertex": "gemini",
    "agent": "interactions",
    "antigravity-preview": "antigravity",
}


def resolve_format_name(name: str) -> str:
    """Normaliza o nome de um formato para a chave canonica do schema."""
    fmt = (name or "").lower()
    return _ALIASES.get(fmt, fmt)


FORMAT_HUB = "interactions"


# ── Construcao dinamica baseada nos Schemas JSON ─────────────────────────


def _compile_mapping_entry(entry: list[str]) -> tuple[str, str, Any, Any]:
    src_path, dst_path, fwd_name, inv_name = entry[0], entry[1], entry[2], entry[3]
    return (src_path, dst_path, _TRANSFORMS.get(fwd_name), _TRANSFORMS.get(inv_name))


def get_schema(format_name: str) -> dict[str, list[tuple[str, str, Any, Any]]]:
    """Retorna schema {request: [...], response: [...]} derivado do JSON correspondente."""
    fmt = resolve_format_name(format_name)
    try:
        schema = _load_schema(fmt)
        raw_mappings = schema.get("mappings", {})
        return {
            "request": [_compile_mapping_entry(e) for e in raw_mappings.get("request", [])],
            "response": [_compile_mapping_entry(e) for e in raw_mappings.get("response", [])],
        }
    except FileNotFoundError:
        return {"request": [], "response": []}


def get_mapping(src_fmt: str, dst_fmt: str, direction: str = "request") -> list[tuple[str, str, Any]]:
    """
    Retorna mapeamentos ja orientados para src -> dst, via hub.

    - fmt -> hub : pares (src, dst) com transform_fwd.
    - hub -> fmt : pares (src, dst) INVERTIDOS com transform_inv.
    - fmt1 -> fmt2 (ambos nao-hub): vazio — transcode faz a ponte via hub.

    direction: "request" | "response" (qual secao do schema usar).
    """
    src = resolve_format_name(src_fmt)
    dst = resolve_format_name(dst_fmt)

    if src == dst:
        return [
            (e[0], e[1], e[2])
            for e in get_schema(src).get(direction, [])
        ]

    if src == FORMAT_HUB:
        # hub -> fmt: inverte (src_path, dst_path) e usa transform_inv
        return [
            (entry[1], entry[0], entry[3])
            for entry in get_schema(dst).get(direction, [])
        ]

    if dst == FORMAT_HUB:
        # fmt -> hub: orientacao natural, transform_fwd
        return [
            (entry[0], entry[1], entry[2])
            for entry in get_schema(src).get(direction, [])
        ]

    # Ambos nao-sao-hub: usa hub como ponte (transcode faz src->hub->dst)
    return []


def get_all_mappings(src_fmt: str, dst_fmt: str) -> list[tuple[str, str, Any]]:
    """Retorna todos os mapeamentos (request + response) para o par."""
    result = []
    for d in ("request", "response"):
        result.extend(get_mapping(src_fmt, dst_fmt, d))
    return result


def supported_formats() -> list[str]:
    """Lista todos os formatos que possuem schemas JSON no diretorio format_schemas/."""
    try:
        sdir = _schema_dir()
        return sorted([p.stem for p in sdir.glob("*.json")])
    except FileNotFoundError:
        return ["openai", "gemini", "interactions", "antigravity"]


def supported_pairs() -> list[tuple[str, str]]:
    """Todos os pares (src, dst) suportados, incluindo pontes via hub."""
    fmts = supported_formats()
    return [(a, b) for a in fmts for b in fmts]
