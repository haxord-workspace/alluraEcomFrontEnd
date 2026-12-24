import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, RefreshCw, ArrowLeft } from 'lucide-react';

interface WhatsAppErrorBoundaryProps {
  children: React.ReactNode;
}

interface WhatsAppErrorBoundaryState {
  error: Error | null;
}

/**
 * Route-level boundary for the WhatsApp Campaigns pages. A crash anywhere below here (a bad
 * field access on an unexpected API shape, for example) shows a friendly card with Retry / Back
 * instead of the app's generic error screen, and always logs the real error to the console so it
 * can be diagnosed.
 */
export class WhatsAppErrorBoundary extends React.Component<WhatsAppErrorBoundaryProps, WhatsAppErrorBoundaryState> {
  state: WhatsAppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): WhatsAppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error('[WhatsApp Campaigns] crashed:', error, info.componentStack);
  }

  handleRetry = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-[50vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-stone-200 rounded-2xl p-8 text-center shadow-xs">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle size={26} />
            </div>
            <h2 className="font-serif text-xl text-stone-900 mb-2">Something went wrong</h2>
            <p className="text-xs font-sans text-stone-500 mb-6 leading-relaxed">
              This page ran into an unexpected error. The details were logged to the browser console.
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-stone-300 text-xs font-sans font-semibold text-stone-700 hover:bg-stone-100"
              >
                <RefreshCw size={14} /> Retry
              </button>
              <Link
                to="/admin/whatsapp-campaigns"
                onClick={this.handleRetry}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#561C08] text-white text-xs font-sans font-semibold hover:bg-[#561C08]/90"
              >
                <ArrowLeft size={14} /> Back to campaigns
              </Link>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

interface WhatsAppSectionBoundaryProps {
  section: string;
  children: React.ReactNode;
}

interface WhatsAppSectionBoundaryState {
  error: Error | null;
}

/**
 * Small section-level error boundary so a crash inside one panel (live preview, template picker,
 * editor, audience card, recipients table, link picker, header image uploader) never blanks the
 * whole page. Logs the section name and error to console.error; Retry resets local state.
 */
export class WhatsAppSectionBoundary extends React.Component<
  WhatsAppSectionBoundaryProps,
  WhatsAppSectionBoundaryState
> {
  state: WhatsAppSectionBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): WhatsAppSectionBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error(`[WhatsApp Campaigns] section crashed (${this.props.section}):`, error, info.componentStack);
  }

  handleRetry = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          className="bg-white border border-rose-200 rounded-2xl p-4 text-center space-y-2.5 shadow-xs"
        >
          <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center mx-auto">
            <AlertTriangle size={18} />
          </div>
          <p className="text-xs font-sans font-semibold text-stone-800">
            Could not render {this.props.section}.
          </p>
          <p className="text-[11px] font-sans text-stone-500">
            The error was logged to the browser console. You can retry this section without leaving the page.
          </p>
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg border border-stone-300 text-xs font-sans font-semibold text-stone-700 hover:bg-stone-100"
          >
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
