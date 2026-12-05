"""Borda IR ↔ schema externo do gateway.

O gateway é o mux com cache: não importa o engine, não faz inferência e não
conhece formato em Python. Toda a forma (paths, campos obrigatórios, símbolos,
binding de tool call, sentinel) vem do ``format_schemas/<formato>.json``, gerado
da spec publicada pelo upstream. Aqui só há operadores genéricos de estrutura.
"""

from __future__ import annotations

import json
import time
import uuid
from functools import lru_cache
from pathlib import Path
from typing import Any


def _schema_dir() -> Path:
    for parent in Path(__file__).resolve().parents:
        candidate = parent / "format_schemas"
        if candidate.is_dir():
            return candidate
    raise FileNotFoundError("format_schemas/ não encontrado a partir do adapter")


@lru_cache(maxsize=None)
def _load_schema(fmt: str) -> dict[str, Any]:
    return json.loads((_schema_dir() / f"{fmt}.json").read_text(encoding="utf-8"))


def _get(data: dict, path: str, default: Any = None) -> Any:
    current: Any = data
    for part in path.split("."):
        if not isinstance(current, dict) or part not in current:
            return default
        current = current[part]
    return current


def _container(parts: list[str], index: int) -> Any:
    """Cria dict ou lista conforme o próximo segmento é numérico."""
    return [] if parts[index + 1].isdigit() else {}


def _set(data: dict, path: str, value: Any) -> None:
    parts = path.split(".")
    current = data
    for i, part in enumerate(parts[:-1]):
        if part.isdigit():
            idx = int(part)
            while len(current) <= idx:
                current.append(_container(parts, i))
            current = current[idx]
        else:
            if not isinstance(current.get(part), (dict, list)):
                current[part] = _container(parts, i)
            current = current[part]
    last = parts[-1]
    if last.isdigit():
        idx = int(last)
        while len(current) <= idx:
            current.append(None)
        current[idx] = value
    else:
        current[last] = value


def _sibling(path: str, template: str) -> str:
    """Troca a última chave de ``path`` pela última chave de ``template``."""
    return f"{path.rsplit('.', 1)[0]}.{template.rsplit('.', 1)[-1]}"


def _as_declared(value: Any, declared_type: str) -> Any:
    if declared_type == "string" and not isinstance(value, str):
        return json.dumps(value if value is not None else {}, ensure_ascii=False)
    return value


# ── GatewayResponse → hub (IR) ───────────────────────────────────────────


def response_to_hub(
    response: Any,
    *,
    fallback_model: str = "",
    completion_id: str = "",
) -> dict[str, Any]:
    """Converte a resposta do upstream para o hub canônico sem perder tools."""
    message = response.message
    content = message.content or ""

    steps: list[dict[str, Any]] = [
        {"type": "model_output", "content": [{"type": "text", "text": content}]}
    ]
    if getattr(message, "thoughts", None):
        steps[0]["thoughts"] = message.thoughts

    for call in getattr(message, "tool_calls", None) or []:
        function = call.function
        steps.append(
            {
                "type": "function_call",
                "name": function.name,
                "arguments": function.arguments,
                "call_id": call.id,
            }
        )

    usage = getattr(response, "usage", None)
    return {
        "id": completion_id or getattr(response, "id", "") or "",
        "model": fallback_model or getattr(response, "model", "") or "",
        "finish_reason": getattr(response, "finish_reason", "") or "",
        "steps": steps,
        "usage": {
            "promptTokenCount": getattr(usage, "prompt_tokens", 0),
            "candidatesTokenCount": getattr(usage, "completion_tokens", 0),
            "totalTokenCount": getattr(usage, "total_tokens", 0),
        },
    }


# ── hub (IR) → envelope externo ──────────────────────────────────────────


_REQUIRED_CONTRACT_KEYS = (
    "schema",
    "stream_schema",
    "object",
    "index_path",
    "finish_path",
    "tool_calls_path",
    "message_tool_calls_path",
    "role_path",
    "content_path",
    "sentinel",
    "tool_call",
)


class FormatEnvelope:
    """Aplica o contrato declarado no JSON ao hub. Nenhum `if` por formato."""

    @staticmethod
    def supports(fmt: str) -> bool:
        """O formato tem contrato de envelope declarado no JSON?"""
        try:
            contract = _load_schema(fmt)["contract"]["response"]
        except (KeyError, FileNotFoundError):
            return False
        return all(key in contract for key in _REQUIRED_CONTRACT_KEYS)

    @staticmethod
    def completion_id(fmt: str) -> str:
        """ID estável, com o prefixo declarado pela spec do formato."""
        contract = _load_schema(fmt)["contract"]["response"]
        return f"{contract.get('id_prefix', '')}{uuid.uuid4().hex}"

    def build(
        self,
        hub: dict[str, Any],
        fmt: str,
        *,
        stream: bool = False,
        created: int | None = None,
    ) -> dict[str, Any]:
        schema = _load_schema(fmt)
        contract = schema["contract"]["response"]
        steps = hub.get("steps") or []
        symbols = schema.get("symbols", {})

        has_calls = any(step.get("type") == "function_call" for step in steps)
        finish = hub.get("finish_reason") or ""
        finish = symbols.get("step_to_finish", {}).get(finish, finish)
        if not finish:
            fallback_step = "function_call" if has_calls else "model_output"
            finish = symbols.get("step_to_finish", {}).get(fallback_step, "stop")

        text = "".join(
            part.get("text", "")
            for step in steps
            if step.get("type") == "model_output"
            for part in step.get("content", [])
            if isinstance(part, dict)
        )
        role_step = next(
            (s.get("type") for s in steps if s.get("type") in ("model_output", "function_call")),
            "model_output",
        )
        role = symbols.get("step_to_role", {}).get(role_step, "assistant")

        schema_name = contract["stream_schema"] if stream else contract["schema"]
        required = schema["schemas"].get(schema_name, {}).get("required", [])
        object_field = _get(
            schema, f"schemas.{schema_name}.properties.object.const"
        ) or contract.get("object", "chat.completion")
        metadata = {
            "id": hub.get("id") or "",
            "model": hub.get("model") or "",
            "created": created if created is not None else int(time.time()),
            "object": object_field,
        }

        wire: dict[str, Any] = {
            field: metadata[field] for field in required if field in metadata
        }
        _set(wire, contract["index_path"], 0)
        _set(wire, contract["finish_path"], finish)

        target_path = contract["tool_calls_path"] if stream else contract["message_tool_calls_path"]
        _set(wire, _sibling(target_path, contract["role_path"]), role)
        _set(wire, _sibling(target_path, contract["content_path"]), text)

        usage = hub.get("usage") or hub.get("usageMetadata")
        if usage and not stream:
            wire["usage"] = {
                "prompt_tokens": usage.get("prompt_tokens", usage.get("promptTokenCount", 0)),
                "completion_tokens": usage.get("completion_tokens", usage.get("candidatesTokenCount", 0)),
                "total_tokens": usage.get("total_tokens", usage.get("totalTokenCount", 0)),
            }

        calls = [step for step in steps if step.get("type") == "function_call"]
        if calls:
            binding = contract["tool_call"]
            tool_schema = schema["schemas"][binding["schema"]]
            function_props = tool_schema["properties"][binding["function"]]["properties"]
            wire_calls = [
                {
                    binding["id"]: step.get("call_id") or "",
                    binding["type"]: tool_schema["properties"][binding["type"]].get(
                        "const", "function"
                    ),
                    binding["function"]: {
                        binding["name"]: step.get("name") or "",
                        binding["arguments"]: _as_declared(
                            step.get("arguments"),
                            function_props[binding["arguments"]].get("type", "string"),
                        ),
                    },
                }
                for step in calls
            ]
            _set(wire, target_path, wire_calls)

        return wire

    def chunk(self, hub: dict[str, Any], fmt: str) -> bytes:
        """Um chunk SSE, sem o sentinel (quem fecha a stream é ``end``)."""
        payload = json.dumps(self.build(hub, fmt, stream=True), ensure_ascii=False)
        return f"data: {payload}\n\n".encode()

    @staticmethod
    def end(fmt: str) -> bytes:
        """Sentinel de fim, lido do schema do formato."""
        sentinel = _load_schema(fmt)["contract"]["response"]["sentinel"]
        return f"data: {sentinel}\n\n".encode()

    def sse(self, hub: dict[str, Any], fmt: str) -> bytes:
        """Chunk + sentinel, para testes e consumers que feitam sozinhos."""
        return self.chunk(hub, fmt) + self.end(fmt)
