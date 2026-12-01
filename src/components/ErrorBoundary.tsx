import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let readable = error.message;
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        readable = `Error de permisos o red (${parsed.operationType ?? 'operación'}): ${parsed.error}`;
      }
    } catch {
      // Keep original message
    }
    return { hasError: true, errorMessage: readable };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#0E0E0E] p-6 text-white">
          <div className="max-w-md w-full rounded-xl border border-white/10 bg-[#151515] p-6 shadow-2xl">
            <div className="flex items-center gap-3 text-[#A78BFA] mb-3">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h2 className="text-base font-semibold text-white">
                Ocurrió un problema inesperado
              </h2>
            </div>
            <p className="text-sm text-[#8C8C8C] mb-5 leading-relaxed">
              {this.state.errorMessage || 'No se pudo completar la operación solicitada.'}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.reload();
              }}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-b from-[#2F6BFF] to-[#5A4CF5] px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/15 hover:brightness-110 transition-all cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
