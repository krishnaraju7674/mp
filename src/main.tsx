import React, { Component, ErrorInfo, ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import { AppUpdate } from './components/AppUpdate';
import App from './App';
import '@fontsource-variable/dm-sans';
import './index.css';
import './light.css';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('SepsisCDSS Uncaught Render Error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0E14] text-white flex flex-col items-center justify-center p-6 font-sans">
          <div className="clay-card p-8 border border-cyan-500/40 rounded-3xl max-w-lg w-full text-center space-y-4 shadow-[0_0_50px_rgba(0,229,255,0.15)]">
            <div className="w-12 h-12 rounded-full bg-cyan-500/20 text-[#00E5FF] flex items-center justify-center mx-auto border border-cyan-500/40">
              <svg className="w-6 h-6 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h1 className="text-xl font-bold font-header text-white">Clinical Command Center Recovered</h1>
            <p className="text-xs text-cyan-200/80 leading-relaxed font-mono">
              The Sepsis AI Engine caught an interface rendering exception. Click below to restore full dashboard state.
            </p>
            <div className="p-3 bg-black/50 rounded-xl border border-white/10 text-[11px] font-mono text-red-400 text-left overflow-auto max-h-32">
              {this.state.error?.toString() || 'Unknown render error'}
            </div>
            <button
              onClick={() => {
                this.setState({ hasError: false, error: null });
                window.location.reload();
              }}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#00E5FF] to-blue-600 text-slate-950 font-bold font-mono text-xs hover:opacity-90 transition-opacity shadow-[0_0_20px_rgba(0,229,255,0.4)]"
            >
              Restore Dashboard
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
      <AppUpdate />
    </ErrorBoundary>
  </React.StrictMode>
);

if (import.meta.env.PROD && 'serviceWorker' in navigator && !(window as any).Capacitor?.isNativePlatform?.()) {
  navigator.serviceWorker.register('/sw.js').catch(() => console.warn('Static cache unavailable.'));
}
