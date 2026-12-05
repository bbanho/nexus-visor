"""
Matriz de Transcodificacao (M) — Dados Puros.

Hub canonico = Interactions API (formato mais generico).
A matriz so define formato <-> hub. Transcode usa hub como ponte.
MxN colapsa para M+N.

Cada entrada e uma 4-tupla bidirecional (dados, nao codigo):
    (src_path, dst_path, transform_fwd, transform_inv)

- `transform_fwd`: aplicado ao valor extraido de `src_path` (formato -> hub).
- `transform_inv`: aplicado ao valor extraido de `src_path` quando a
  orientacao e invertida (hub -> formato).
- `None` = identidade (o campo raramente precisa ser processado).

`get_mapping(src, dst, direction)` devolve ja orientado:
- fmt -> hub : pares (src, dst) com transform_fwd.
- hub -> fmt : pares (src, dst) invertidos com transform_inv.
"""

from __future__ import annotations
from typing import Any

# ── Helpers de transformacao de simbolo (nao de dado) ────────────────────

_ROLE_TO_STEP = {
    "user": "user_input",
    "assistant": "model_output",
    "model": "model_output",
    "system": "system_input",
    "tool": "function_result",
    "developer": "user_input",
}
_STEP_TO_ROLE = {
    "user_input": "user",
    "model_output": "assistant",
    "system_input": "system",
    "function_result": "tool",
}
_STEP_TO_ROLE_GEMINI = {
    "user_input": "user",
    "model_output": "model",
    "system_input": "system",
    "function_result": "tool",
}

_FINISH_TO_STEP = {
    "stop": "model_output",
    "length": "model_output",
    "tool_calls": "function_call",
}
_STEP_TO_FINISH = {
    "model_output": "stop",
    "function_call": "tool_calls",
}

_GEMINI_FINISH_TO_STEP = {
    "STOP": "model_output",
    "MAX_TOKENS": "model_output",
}


def _role_fwd(role: str) -> str:
    return _ROLE_TO_STEP.get(role, "user_input")


def _role_inv(step_type: str) -> str:
    return _STEP_TO_ROLE.get(step_type, "user")


def _role_inv_gemini(step_type: str) -> str:
    return _STEP_TO_ROLE_GEMINI.get(step_type, "user")


def _text_blocks_to_str(blocks: Any) -> str:
    if isinstance(blocks, str):
        return blocks
    if isinstance(blocks, list):
        return "".join(
            b.get("text", "") for b in blocks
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


def _gemini_fc_to_step(fc: dict) -> dict:
    return {
        "type": "function_call",
        "name": fc.get("name", ""),
        "arguments": fc.get("args", {}),
    }


def _step_to_gemini_fc(step: dict) -> dict:
    return {"name": step.get("name", ""), "args": step.get("arguments", {})}


# ── Aliases de nome de formato ───────────────────────────────────────────

# ADR-048: as chaves abaixo são NOMES DE FORMATO, não campos de wire.
# `agent` como campo é o harness Antigravity (`interactions_outbound.py:164`)
# e NÃO deve ser confundido com este alias. Mantido por compatibilidade de
# roteamento; candidato a depreciação/apontamento para `antigravity`.
_ALIASES = {
    "google": "gemini",
    "google_native": "gemini",
    "vertex": "gemini",
    "agent": "interactions",
    "antigravity-preview": "antigravity",
}


def resolve_format_name(name: str) -> str:
    """Normaliza o nome de um formato para a chave canonica do SCHEMAS."""
    fmt = (name or "").lower()
    return _ALIASES.get(fmt, fmt)


# ── Matriz: formato <-> hub (Interactions) ──────────────────────────────

# Cada entrada: (src_path, dst_path, transform_fwd, transform_inv)
# Orientacao das secoes: formato -> hub.
# `get_mapping` inverte para hub -> formato usando transform_inv.

FORMAT_HUB = "interactions"

SCHEMAS: dict[str, dict[str, list[tuple[str, str, Any, Any]]]] = {

    # =====================================================================
    # OPENAI <-> HUB
    # =====================================================================
    "openai": {
        "request": [
            ("model", "model", None, None),
            ("messages.{i}.role", "input.{i}.type", _role_fwd, _role_inv),
            ("messages.{i}.content", "input.{i}.content.0", _text_to_block, _block_to_text),
            ("messages.{i}.tool_call_id", "input.{i}.call_id", None, None),
            ("messages.{i}.name", "input.{i}.name", None, None),
            ("messages.{i}.tool_calls", "steps", _tool_calls_to_steps, _steps_to_tool_calls),
            ("tools", "tools", None, None),
            ("tool_choice", "tool_config", None, None),
            ("system", "system_instruction", _system_messages_to_instruction, _instruction_to_system_messages),
            ("stream", "stream", None, None),
            ("temperature", "thinkingConfig.temperature", None, None),
            ("max_tokens", "thinkingConfig.maxOutputTokens", None, None),
            ("top_p", "thinkingConfig.topP", None, None),
        ],
        "response": [
            ("id", "id", None, None),
            ("model", "model", None, None),
            ("object", "object", None, None),
            ("choices.0.message.role", "steps.-1.type", _role_fwd, _role_inv),
            ("choices.0.message.content", "steps.-1.content", _str_to_text_blocks, _text_blocks_to_str),
            ("choices.0.message.tool_calls", "steps", _tool_calls_to_steps, _steps_to_tool_calls),
            ("choices.0.finish_reason", "steps.-1.type", lambda fr: _FINISH_TO_STEP.get(fr, "model_output"), lambda st: _STEP_TO_FINISH.get(st, "stop")),
            ("choices.0.index", "steps.-1.index", None, None),
            ("choices.0.delta.role", "steps.-1.type", _role_fwd, _role_inv),
            ("choices.0.delta.content", "steps.-1.content", _str_to_text_blocks, _text_blocks_to_str),
            ("usage", "usageMetadata", _usage_openai_to_gemini, _usage_gemini_to_openai),
        ],
    },

    # =====================================================================
    # GEMINI <-> HUB
    # =====================================================================
    "gemini": {
        "request": [
            ("model", "model", None, None),
            ("contents.{i}.role", "input.{i}.type", _role_fwd, _role_inv_gemini),
            ("contents.{i}.parts.{j}.text", "input.{i}.content.{j}", _text_to_block, _block_to_text),
            ("contents.{i}.parts.{j}.functionCall", "input.{i}", _gemini_fc_to_step, _step_to_gemini_fc),
            ("system_instruction.parts.{i}.text", "system_instruction", lambda parts: {"parts": [{"text": p.get("text", "")} for p in parts]}, lambda instr: [{"text": p.get("text", "")} for p in instr.get("parts", [])]),
            ("tools", "tools", None, None),
            ("generationConfig.temperature", "thinkingConfig.temperature", None, None),
            ("generationConfig.maxOutputTokens", "thinkingConfig.maxOutputTokens", None, None),
            ("generationConfig.topP", "thinkingConfig.topP", None, None),
            ("generationConfig.thinkingConfig.includeThoughts", "thinkingConfig.includeThoughts", None, None),
        ],
        "response": [
            ("id", "id", None, None),
            ("model", "model", None, None),
            ("candidates.0.content.role", "steps.-1.type", _role_fwd, _role_inv_gemini),
            ("candidates.0.content.parts.{i}.text", "steps.-1.content.{i}", _text_to_block, _block_to_text),
            ("candidates.0.content.parts.{i}.functionCall", "steps", lambda fcs: [_gemini_fc_to_step(fc) for fc in (fcs if isinstance(fcs, list) else [fcs])], _steps_to_tool_calls),
            ("candidates.0.finishReason", "steps.-1.type", lambda fr: _GEMINI_FINISH_TO_STEP.get(fr, "model_output"), lambda st: "STOP" if st == "model_output" else _STEP_TO_FINISH.get(st, "STOP")),
            ("candidates.0.index", "steps.-1.index", None, None),
            ("usageMetadata", "usageMetadata", None, None),
        ],
    },

    # =====================================================================
    # INTERACTIONS <-> HUB — perfil Gemini (wire family Interactions)
    # ---------------------------------------------------------------------
    # ADR-048: um envelope, dois perfis. O discriminante é
    # `is_antigravity = bool(agent) or is_antigravity_model(model)` em
    # interactions_outbound.py:115. Neste perfil `model` é permitido;
    # `agent`, `store`, `environment`, `steps_enabled`, `object` e
    # `agent_config` SÃO PROIBIDOS (upstream rejeita agent+model com 400).
    # `background` e `output_text` foram removidos: nunca existiram em
    # nenhum adapter (ADR-048 §2.5).
    # =====================================================================
    "interactions": {
        "request": [
            ("model", "model", None, None),
            ("input", "input", None, None),
            ("previous_interaction_id", "previous_interaction_id", None, None),
            ("system_instruction", "system_instruction", None, None),
            ("tools", "tools", None, None),
            ("stream", "stream", None, None),
        ],
        "response": [
            # Gemini usa `interactionId`; Antigravity usa `id` (ver abaixo).
            ("interactionId", "id", None, None),
            ("model", "model", None, None),
            ("steps", "steps", None, None),
            ("usageMetadata", "usageMetadata", None, None),
        ],
    },

    # =====================================================================
    # ANTIGRAVITY <-> HUB — perfil Antigravity (mesmo wire family)
    # ---------------------------------------------------------------------
    # Campos reais em interactions_outbound.py:155-181 (branch
    # `if is_antigravity`). `model` NÃO vai no payload (violação → 400).
    # `system_instruction` + `agent_config.type=dynamic` são o fix ADR-016:
    # o Cloud Run rejeita a entrada tipada `system_prompt` no input[].
    # =====================================================================
    "antigravity": {
        "request": [
            ("agent", "agent", None, None),
            ("environment", "environment", None, None),
            ("store", "store", None, None),
            ("steps_enabled", "steps_enabled", None, None),
            ("object", "object", None, None),
            ("system_instruction", "system_instruction", None, None),
            ("agent_config", "agent_config", None, None),
            ("input", "input", None, None),
            ("previous_interaction_id", "previous_interaction_id", None, None),
            ("tools", "tools", None, None),
            ("stream", "stream", None, None),
        ],
        "response": [
            ("id", "id", None, None),
            ("model", "model", None, None),
            ("agent", "agent", None, None),
            ("environment_id", "environment_id", None, None),
            ("steps", "steps", None, None),
            ("usageMetadata", "usageMetadata", None, None),
        ],
    },
}


# ── Utilitarios ────────────────────────────────────────────────────────

def get_schema(format_name: str) -> dict[str, list[tuple[str, str, Any, Any]]]:
    """Retorna schema {request: [...], response: [...]} para o formato."""
    fmt = resolve_format_name(format_name)
    return SCHEMAS.get(fmt, {"request": [], "response": []})


def get_mapping(src_fmt: str, dst_fmt: str, direction: str = "request") -> list[tuple[str, str, Any]]:
    """
    Retorna mapeamentos ja orientados para src -> dst, via hub.

    - fmt -> hub : pares (src, dst) com transform_fwd.
    - hub -> fmt : pares (src, dst) INVERTIDOS com transform_inv.
    - fmt1 -> fmt2 (ambos nao-hub): vazio — transcode faz a ponte via hub.

    direction: "request" | "response" (qual seccao do schema usar).
    """
    src = resolve_format_name(src_fmt)
    dst = resolve_format_name(dst_fmt)

    if src == dst:
        return get_schema(src).get(direction, [])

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
    return list(SCHEMAS.keys())


def supported_pairs() -> list[tuple[str, str]]:
    """Todos os pares (src, dst) suportados, incluindo pontes via hub."""
    fmts = supported_formats()
    return [(a, b) for a in fmts for b in fmts]


if __name__ == "__main__":
    print("Formatos suportados:", supported_formats())
    for f in supported_formats():
        sch = get_schema(f)
        print(f"  {f}: request={len(sch['request'])}, response={len(sch['response'])}")
