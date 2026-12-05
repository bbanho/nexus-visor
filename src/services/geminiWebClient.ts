import type {
  GeminiAuthMode,
  GroundingCitation,
  GroundingMode,
} from '../types/nexus';
import { getInMemoryGoogleToken } from './googleAuthClient';

export interface GeminiInferenceResult {
  ok: boolean;
  text: string;
  authMode: GeminiAuthMode;
  groundingMode: GroundingMode;
  citations: GroundingCitation[];
  warnings: string[];
  errorMessage?: string;
}

interface RawGroundingChunk {
  web?: { uri?: string; title?: string };
  maps?: {
    uri?: string;
    title?: string;
    placeAnswerSources?: { reviewSnippets?: Array<{ content?: string }> };
  };
}

function extractCitations(rawChunks: RawGroundingChunk[] | undefined): GroundingCitation[] {
  if (!Array.isArray(rawChunks)) return [];
  const citations: GroundingCitation[] = [];
  for (const chunk of rawChunks) {
    if (chunk.web?.uri) {
      citations.push({
        kind: 'web',
        title: chunk.web.title || chunk.web.uri,
        uri: chunk.web.uri,
      });
    } else if (chunk.maps?.uri) {
      citations.push({
        kind: 'maps',
        title: chunk.maps.title || 'Google Maps Place',
        uri: chunk.maps.uri,
        snippet: chunk.maps.placeAnswerSources?.reviewSnippets?.[0]?.content,
      });
    }
    if (citations.length >= 12) break;
  }
  return citations;
}

async function resolveOptionalGeo(): Promise<{ latitude: number; longitude: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return null;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 1800);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer);
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
      { timeout: 1600 },
    );
  });
}

async function callDirectGeminiOAuth(params: {
  token: string;
  prompt: string;
  groundingMode: GroundingMode;
  latLng: { latitude: number; longitude: number } | null;
}): Promise<{ ok: boolean; text?: string; citations?: GroundingCitation[]; errorMessage?: string }> {
  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts: [{ text: params.prompt }] }],
  };

  if (params.groundingMode === 'search') {
    body.tools = [{ google_search: {} }];
  } else if (params.groundingMode === 'maps') {
    body.tools = [{ google_maps: {} }];
    if (params.latLng) {
      body.toolConfig = {
        retrievalConfig: {
          latLng: params.latLng,
        },
      };
    }
  }

  for (const modelId of ['gemini-4-hydrogen', 'gemini-2.5-flash']) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.token}`,
        },
        body: JSON.stringify(body),
      },
    );

    if (res.status === 404) continue;

    const payload = (await res.json().catch(() => null)) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        groundingMetadata?: { groundingChunks?: RawGroundingChunk[] };
      }>;
      error?: { message?: string };
    } | null;

    if (!res.ok || !payload) {
      return {
        ok: false,
        errorMessage:
          payload?.error?.message || `OAuth Web Gemini retornou HTTP ${res.status}.`,
      };
    }

    const candidate = payload.candidates?.[0];
    const text = (candidate?.content?.parts || [])
      .map((p) => p.text || '')
      .join('\n')
      .trim();

    return {
      ok: true,
      text,
      citations: extractCitations(candidate?.groundingMetadata?.groundingChunks),
    };
  }

  return {
    ok: false,
    errorMessage: 'Nenhum endpoint compatível respondeu ao token OAuth Web.',
  };
}

export async function generateWithGeminiPriority(params: {
  prompt: string;
  groundingMode?: GroundingMode;
  preferOAuth?: boolean;
}): Promise<GeminiInferenceResult> {
  const groundingMode = params.groundingMode || 'none';
  const preferOAuth = params.preferOAuth !== false;
  const warnings: string[] = [];

  const latLng = groundingMode === 'maps' ? await resolveOptionalGeo() : null;
  const token = preferOAuth ? getInMemoryGoogleToken() : null;

  if (token) {
    try {
      const oauthRes = await callDirectGeminiOAuth({
        token,
        prompt: params.prompt,
        groundingMode,
        latLng,
      });
      if (oauthRes.ok && oauthRes.text) {
        return {
          ok: true,
          text: oauthRes.text,
          authMode: 'oauth_web',
          groundingMode,
          citations: oauthRes.citations || [],
          warnings,
        };
      }
      warnings.push(
        `OAuth Web (${oauthRes.errorMessage || 'sem resposta'}) acionou fallback automático para o proxy de servidor.`,
      );
    } catch (err) {
      warnings.push(
        `Falha OAuth Web (${err instanceof Error ? err.message : 'erro de rede'}) acionou fallback no servidor.`,
      );
    }
  } else if (preferOAuth) {
    warnings.push(
      'Sessão Google OAuth Web não autenticada em memória; usando proxy de servidor protegido como alternativa.',
    );
  }

  try {
    const proxyRes = await fetch('/api/nexus/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: params.prompt,
        groundingMode,
        latLng,
      }),
    });
    const data = (await proxyRes.json()) as {
      ok?: boolean;
      text?: string;
      citations?: GroundingCitation[];
      message?: string;
    };
    if (!proxyRes.ok || !data.ok) {
      return {
        ok: false,
        text: '',
        authMode: 'server_proxy',
        groundingMode,
        citations: [],
        warnings,
        errorMessage: data.message || `Falha no proxy Gemini (${proxyRes.status}).`,
      };
    }

    return {
      ok: true,
      text: data.text || '',
      authMode: 'server_proxy',
      groundingMode,
      citations: Array.isArray(data.citations) ? data.citations : [],
      warnings,
    };
  } catch (err) {
    return {
      ok: false,
      text: '',
      authMode: 'server_proxy',
      groundingMode,
      citations: [],
      warnings,
      errorMessage:
        err instanceof Error ? err.message : 'Erro de rede ao consultar Gemini.',
    };
  }
}
