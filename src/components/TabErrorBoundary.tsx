import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface TabErrorBoundaryProps {
  children: React.ReactNode;
  sectionName?: string;
  resetKey?: string | number;
  onReturnHome?: () => void;
  compact?: boolean;
}

interface TabErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class TabErrorBoundary extends React.Component<
  TabErrorBoundaryProps,
  TabErrorBoundaryState
> {
  constructor(props: TabErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): TabErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'An unexpected rendering issue occurred in this workspace view.';
    return { hasError: true, errorMessage: message };
  }

  override componentDidUpdate(prevProps: TabErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  override componentDidCatch(error: Error) {
    console.error(`[Deep Connect:${this.props.sectionName || 'Workspace'}]`, error);
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  override render() {
    if (this.state.hasError) {
      if (this.props.compact) {
        return (
          <div className="fixed bottom-20 right-4 z-50 max-w-xs rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] p-3.5 shadow-xl flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-xs font-semibold text-[#111318] dark:text-white">
                {this.props.sectionName || 'Overlay'} reset required
              </p>
              <p className="text-[11px] text-[#525763] dark:text-[#A1A1AA] line-clamp-2">
                {this.state.errorMessage}
              </p>
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gradient-to-r from-[#0866FF] to-[#6428E8] text-white text-[11px] font-semibold cursor-pointer hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0866FF]"
              >
                <RefreshCw className="w-3 h-3" />
                Reload
              </button>
            </div>
          </div>
        );
      }

      return (
        <div className="h-full min-h-[360px] flex items-center justify-center p-6 bg-[#F4F3EF] dark:bg-[#09090B]">
          <div className="w-full max-w-md rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] p-6 sm:p-8 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-[#111318] dark:text-white">
                {this.props.sectionName
                  ? `${this.props.sectionName} encountered an issue`
                  : 'Something went wrong'}
              </h2>
              <p className="text-xs text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                {this.state.errorMessage}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:opacity-95 text-white text-xs font-semibold cursor-pointer transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0866FF] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#111115]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Try Again
              </button>
              {this.props.onReturnHome && (
                <button
                  type="button"
                  onClick={() => {
                    this.handleReset();
                    this.props.onReturnHome?.();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] text-xs font-semibold text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#27272A] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0866FF]"
                >
                  <Home className="w-3.5 h-3.5" />
                  Go to Home
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
