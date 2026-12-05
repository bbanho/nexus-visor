import { AlertTriangle, CheckCircle2, Loader2, WifiOff } from 'lucide-react';
import type { ConnectionState, DataSourceMode } from '../types/nexus';
import { connectionLabel } from '../utils/formatters';

interface StatusIndicatorProps {
  mode: DataSourceMode;
  connectionState: ConnectionState;
}

export function StatusIndicator({ mode, connectionState }: StatusIndicatorProps) {
  const label = connectionLabel(connectionState, mode);

  if (mode === 'demo') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }

  if (connectionState === 'connected') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }

  if (connectionState === 'connecting') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-800 whitespace-nowrap shrink-0">
        <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-800 whitespace-nowrap shrink-0">
      <WifiOff className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
