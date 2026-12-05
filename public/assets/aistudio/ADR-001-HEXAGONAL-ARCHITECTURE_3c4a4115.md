# ADR-001: Adoção de Arquitetura Hexagonal

## Status
Accepted

## Context
O sistema precisava lidar com múltiplos protocolos de entrada (Gemini/OpenAI) e saída (Antigravity/Gemini), resultando em acoplamento excessivo e duplicação de lógica de transcodificação.

## Decision
Adotar a Arquitetura Hexagonal (Ports & Adapters) com um modelo de dados interno canônico (`GatewayRequest`/`GatewayResponse`).

## Consequences
- **Vantagens:** Alta testabilidade, facilidade em adicionar novos provedores, isolamento de bugs de protocolo.
- **Desvantagens:** Aumento inicial na verbosidade do código devido às interfaces e classes de tradução.
