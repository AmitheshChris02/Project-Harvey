import React from 'react';
import { clearSession } from '../../services/auth-client';

type State = { error: Error | null };

/**
 * Last-resort guard: an unexpected render error shows a recovery screen instead of a blank page.
 */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Unhandled UI error', error, info.componentStack);
  }

  private reload = () => window.location.reload();

  private signOutAndReload = () => {
    clearSession();
    window.location.assign('/login');
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center p-5 bg-[#f4f6f9]">
        <div className="card p-8 max-w-md w-full text-center">
          <div className="font-bold text-navy text-lg">Something went wrong</div>
          <p className="text-sm muted mt-2">
            The page hit an unexpected error. Reloading usually fixes it; if it keeps happening, sign out and sign in again.
          </p>
          <div className="flex justify-center gap-2 mt-6">
            <button className="btn" onClick={this.reload}>Reload</button>
            <button className="btn btn-primary" onClick={this.signOutAndReload}>Sign out &amp; reload</button>
          </div>
        </div>
      </div>
    );
  }
}
