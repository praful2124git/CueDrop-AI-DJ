import React from 'react';
import { RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error);
    let friendly = 'Something went wrong while syncing your DJ console.';
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed?.error) {
        friendly = parsed.error.includes('Missing or insufficient permissions')
          ? 'Your session lacks permission for this cloud action. Try signing in again.'
          : parsed.error;
      }
    } catch {
      if (raw && raw.length < 180) friendly = raw;
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: unknown) {
    console.error('CueDrop boundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh items-center justify-center px-4 text-[#FAF6EC] pt-safe pb-safe">
          <div className="liquid-glass-card max-w-md space-y-4 rounded-2xl border border-[#C87D4B]/40 p-7 text-center">
            <h1 className="font-display text-2xl font-semibold">
              CueDrop Sync Interrupted
            </h1>
            <p className="text-xs leading-relaxed text-[#B0947E]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="liquid-glass-btn-primary inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reload CueDrop</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
