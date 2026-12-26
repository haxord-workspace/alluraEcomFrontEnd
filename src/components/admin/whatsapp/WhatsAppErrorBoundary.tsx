import React from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, RefreshCw, ArrowLeft } from 'lucide-react';

interface WhatsAppErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string;
}

interface WhatsAppErrorBoundaryState {
  error: Error | null;
}

/**
 * Route-level boundary for the WhatsApp Campaigns pages. Shows a calm, plain-language fallback
 * with Try again and Back to campaigns (no technical text or stack traces on screen).
 * Resets automatically when `key` or `resetKey` changes on navigation.
 */
export class WhatsAppErrorBoundary extends React.Component<
  WhatsAppErrorBoundaryProps,
  WhatsAppErrorBoundaryState
> {
  state: WhatsAppErrorBoundaryState = { error: null };
  private headingRef = React.createRef<HTMLHeadingElement>();

  static getDerivedStateFromError(error: Error): WhatsAppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.error('[WhatsApp Campaigns] crashed:', error, info.componentStack);
    }
  }

  componentDidUpdate(prevProps: WhatsAppErrorBoundaryProps, prevState: WhatsAppErrorBoundaryState) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
      return;
    }
    if (!prevState.error && this.state.error) {
      this.headingRef.current?.focus();
    }
  }

  handleRetry = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return (
        <div role="alert" className="min-h-[50vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-stone-200 rounded-2xl p-8 text-center shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto mb-4">
              <AlertCircle size={24} />
            </div>
            <h2
              ref={this.headingRef}
              tabIndex={-1}
              className="font-serif text-xl text-stone-900 mb-2 focus:outline-none"
            >
              We couldn&apos;t load this page
            </h2>
            <p className="text-xs font-sans text-stone-500 mb-6 leading-relaxed">
              Something went wrong. Your saved campaigns are safe.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-stone-300 text-xs font-sans font-semibold text-stone-700 hover:bg-stone-100"
              >
                <RefreshCw size={14} /> Try again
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
 * Quiet section-level error boundary so a problem inside one panel (Preview, Message layouts,
 * Message editor, Customers, Recipients, Link picker, Photo upload) never blanks the whole page.
 */
export class WhatsAppSectionBoundary extends React.Component<
  WhatsAppSectionBoundaryProps,
  WhatsAppSectionBoundaryState
> {
  state: WhatsAppSectionBoundaryState = { error: null };
  private headingRef = React.createRef<HTMLParagraphElement>();

  static getDerivedStateFromError(error: Error): WhatsAppSectionBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.error(
        `[WhatsApp Campaigns] section crashed (${this.props.section}):`,
        error,
        info.componentStack
      );
    }
  }

  componentDidUpdate(_prevProps: WhatsAppSectionBoundaryProps, prevState: WhatsAppSectionBoundaryState) {
    if (!prevState.error && this.state.error) {
      this.headingRef.current?.focus();
    }
  }

  handleRetry = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          className="bg-stone-50 border border-amber-200/80 rounded-2xl px-4 py-5 text-center space-y-2.5"
        >
          <p className="text-[10px] uppercase font-bold tracking-wider text-amber-800/80">
            {this.props.section}
          </p>
          <p
            ref={this.headingRef}
            tabIndex={-1}
            className="text-xs font-sans font-medium text-stone-700 focus:outline-none"
          >
            This section couldn&apos;t be shown.
          </p>
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-stone-300 bg-white text-xs font-sans font-semibold text-stone-700 hover:bg-stone-100"
          >
            <RefreshCw size={12} /> Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
