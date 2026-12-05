import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  onCaptureError: (message: string, stack?: string) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Erro de renderização React capturado pelo limite de fronteira.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.props.onCaptureError(
      error.message || 'React ErrorBoundary catch',
      info.componentStack || error.stack,
    );
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="m-6 rounded-xl border border-red-300 dark:border-[#F87171]/50 bg-red-50 dark:bg-[#172236] p-6 space-y-3 text-sm"
        >
          <div className="flex items-center gap-2 font-semibold text-red-900 dark:text-[#F87171]">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            <span>Erro capturado automaticamente na árvore de interface</span>
          </div>
          <p className="text-xs font-mono text-red-800 dark:text-[#DCE4F0]">
            {this.state.errorMessage}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, errorMessage: '' })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-900"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Recuperar renderização e rastrear na linha do tempo</span>
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
