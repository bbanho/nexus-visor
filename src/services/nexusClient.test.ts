import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_ENTITIES } from '../data/demoNexusData';
import {
  getDemoWorkspaceSnapshot,
  loadLiveWorkspaceSnapshot,
  runPromptStudioThroughGateway,
} from './nexusClient';

test('getDemoWorkspaceSnapshot marks all entities as demo origin', () => {
  const snapshot = getDemoWorkspaceSnapshot();
  assert.equal(snapshot.mode, 'demo');
  assert.ok(snapshot.entities.length > 0);
  assert.ok(snapshot.entities.every((e) => e.sourceOrigin === 'demo'));
});

test('loadLiveWorkspaceSnapshot never injects demo data when unconfigured', async () => {
  const snapshot = await loadLiveWorkspaceSnapshot({
    configured: false,
    gatewayUrl: '',
    transport: 'streamable-http',
    hasServerSecret: false,
    authHeaderName: 'Authorization',
    timeoutMs: 12000,
    pollingIntervalMs: 15000,
    toolBindings: {},
  });

  assert.equal(snapshot.mode, 'live');
  assert.equal(snapshot.connectionState, 'unconfigured');
  assert.equal(snapshot.entities.length, 0);
  assert.equal(snapshot.tools.length, 0);
  assert.ok(snapshot.lastError);
});

test('runPromptStudioThroughGateway fails honestly in live mode if promptStudio tool is unmapped', async () => {
  const result = await runPromptStudioThroughGateway({
    mode: 'live',
    request: {
      objective: 'Revisar política de retentativas',
      context: 'Checkout',
      scope: 'all',
      format: 'technical_plan',
      detailLevel: 'balanced',
      constraints: '',
    },
    availableEntities: [],
    toolBindings: {},
  });

  assert.equal(result.ok, false);
  assert.match(result.errorMessage || '', /Nenhuma tool MCP foi mapeada/i);
});

test('runPromptStudioThroughGateway generates demo prompt with sources and explicit demo warning', async () => {
  const result = await runPromptStudioThroughGateway({
    mode: 'demo',
    request: {
      objective: 'Garantir idempotência no ledger e retentativa',
      context: 'pagamentos-core',
      scope: 'pagamentos-core',
      format: 'structured_instruction',
      detailLevel: 'balanced',
      constraints: 'Sem quebra de compatibilidade',
    },
    availableEntities: DEMO_ENTITIES,
    toolBindings: {},
  });

  assert.equal(result.ok, true);
  assert.ok(result.record);
  assert.equal(result.record.origin, 'nexus_model');
  assert.ok(result.record.sources.length > 0);
  assert.ok(result.record.warnings.some((w) => /Modo Demonstração/i.test(w)));
});
