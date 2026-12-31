import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/Button';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Top-level error boundary preventing unhandled render exceptions from blanking the screen.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ANEXIA ErrorBoundary]', error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="mx-auto my-16 max-w-xl rounded-card border border-line-strong bg-surface-pearl p-8 text-center shadow-soft"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-status-error">
            Something went wrong
          </p>
          <h1 className="mt-2 font-display text-3xl text-ink-primary">
            We could not display this page
          </h1>
          <p className="mt-3 text-sm text-ink-secondary">{this.state.message}</p>
          <div className="mt-6 flex justify-center gap-3">
            <Button onClick={this.handleReset}>Try again</Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
