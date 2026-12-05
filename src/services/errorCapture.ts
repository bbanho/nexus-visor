import type {
  CapturedErrorEvent,
  ErrorCaptureSource,
  GitCommitNode,
  NexusChunk,
} from '../types/nexus';
import { classifyCapturedError } from '../utils/gitCausalGraph';

export type ErrorReportHandler = (event: CapturedErrorEvent) => void;

let lastMessageSignature = '';
let lastReportedAt = 0;

export function createCapturedError(params: {
  source: ErrorCaptureSource;
  message: string;
  stack?: string;
  endpoint?: string;
  chunks: NexusChunk[];
  commits: GitCommitNode[];
}): CapturedErrorEvent {
  return classifyCapturedError(params);
}

export function installGlobalErrorCapture(params: {
  chunks: NexusChunk[];
  commits: GitCommitNode[];
  onCapture: ErrorReportHandler;
}): () => void {
  const emit = (source: ErrorCaptureSource, message: string, stack?: string, endpoint?: string) => {
    const cleanMsg = (message || 'Erro desconhecido').trim();
    const now = Date.now();
    // Deduplicate rapid repeated captures within 1.5s
    if (cleanMsg === lastMessageSignature && now - lastReportedAt < 1500) {
      return;
    }
    lastMessageSignature = cleanMsg;
    lastReportedAt = now;

    const captured = classifyCapturedError({
      source,
      message: cleanMsg,
      stack,
      endpoint,
      chunks: params.chunks,
      commits: params.commits,
    });
    params.onCapture(captured);
  };

  const handleWindowError = (event: ErrorEvent) => {
    emit(
      'runtime',
      event.message || 'Uncaught window error',
      event.error instanceof Error ? event.error.stack : `${event.filename}:${event.lineno}`,
    );
  };

  const handleRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : 'Unhandled Promise rejection';
    const stack = reason instanceof Error ? reason.stack : undefined;
    emit('promise', msg, stack);
  };

  window.addEventListener('error', handleWindowError);
  window.addEventListener('unhandledrejection', handleRejection);

  return () => {
    window.removeEventListener('error', handleWindowError);
    window.removeEventListener('unhandledrejection', handleRejection);
  };
}
