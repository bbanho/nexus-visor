export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function eventTypeLabel(
  type:
    | 'query'
    | 'tool_call'
    | 'abstraction_sync'
    | 'insight'
    | 'prompt_studio'
    | 'connection',
): string {
  switch (type) {
    case 'query':
      return 'Consulta';
    case 'tool_call':
      return 'Execução de tool';
    case 'abstraction_sync':
      return 'Abstrações';
    case 'insight':
      return 'Insight';
    case 'prompt_studio':
      return 'Prompt Studio';
    case 'connection':
      return 'Conexão';
  }
}

export function connectionLabel(
  state: 'connected' | 'connecting' | 'disconnected' | 'error' | 'unconfigured',
  mode: 'demo' | 'live',
): string {
  if (mode === 'demo') return 'Modo Demonstração';
  switch (state) {
    case 'connected':
      return 'Conectado';
    case 'connecting':
      return 'Conectando';
    case 'disconnected':
      return 'Desconectado';
    case 'error':
      return 'Erro de conexão';
    case 'unconfigured':
      return 'Sem gateway configurado';
  }
}
