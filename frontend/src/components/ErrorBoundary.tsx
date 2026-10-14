// SPDX-License-Identifier: AGPL-3.0-or-later
import { Component, ErrorInfo, ReactNode } from 'react';
import { ExclamationTriangleIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import i18n from '../i18n';

interface Props {
  children: ReactNode;
  /** Shown under the generic title. Default: the error message. */
  fallbackLabel?: string;
  /** Called once when an error is caught, useful for logging/telemetry. */
  onError?: (error: Error, info: ErrorInfo) => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Catches exceptions thrown during render/lifecycle of its children and
 * shows a fallback UI instead of unmounting the whole app. Offers two
 * actions: retry (remount the subtree) and reload (full page reload).
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Always log to the browser console for dev debugging
    console.error('[ErrorBoundary]', error, info.componentStack);
    this.props.onError?.(error, info);
  }

  handleRetry = (): void => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = (): void => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-[60vh] flex items-center justify-center p-8">
        <div className="max-w-xl w-full bg-surface-secondary border border-danger-border rounded-xl p-8">
          <div className="flex items-start gap-4 mb-6">
            <div className="p-3 rounded-lg bg-danger-bg flex-shrink-0">
              <ExclamationTriangleIcon className="h-6 w-6 text-red-400" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold text-content-primary">{i18n.t('common:errorBoundary.title')}</h2>
              <p className="text-sm text-content-secondary mt-1">
                {this.props.fallbackLabel || i18n.t('common:errorBoundary.fallback')}
              </p>
            </div>
          </div>

          {this.state.error?.message && (
            <pre className="text-xs bg-surface-primary border border-border rounded-lg p-3 overflow-x-auto text-danger font-mono mb-6">
              {this.state.error.message}
            </pre>
          )}

          <div className="flex items-center gap-3">
            <button
              onClick={this.handleRetry}
              className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white text-sm"
            >
              <ArrowPathIcon className="h-4 w-4" />
              {i18n.t('common:errorBoundary.retry')}
            </button>
            <button
              onClick={this.handleReload}
              className="px-4 py-2 text-content-secondary hover:text-content-primary text-sm"
            >
              {i18n.t('common:errorBoundary.reload')}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
