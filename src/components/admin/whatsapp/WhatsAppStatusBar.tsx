import React from 'react';
import { AlertTriangle, MessageCircle, RotateCw } from 'lucide-react';
import { API_BASE_URL } from '../../../service/api';
import type { WhatsAppMarketingStatus } from '../../../types/whatsappCampaign';

interface WhatsAppStatusBarProps {
  status: WhatsAppMarketingStatus | null;
  isLoading?: boolean;
  /** True only when the GET /status request itself failed (not merely still loading). */
  hasError?: boolean;
  onRetry?: () => void;
}

/**
 * True only when the server EXPLICITLY reports one of these flags false. A status that's still
 * loading, failed to load, or simply omitted a flag is never treated as "not set up" — that
 * would wrongly block New/Send for an account the server never actually disabled.
 */
const isExplicitlyNotSetUp = (status: WhatsAppMarketingStatus | null): boolean =>
  !!status && (status.enabled === false || status.whatsappConfigured === false || status.templatesConfigured === false);

/** The specific flag that's false, for the banner's own explanation and for a disabled button's tooltip. */
export const notSetUpReason = (status: WhatsAppMarketingStatus | null): string => {
  if (!status) return '';
  if (status.enabled === false) return 'WhatsApp marketing is turned off for this account (enabled: false).';
  if (status.whatsappConfigured === false) return 'The WhatsApp Business connection is not configured (whatsappConfigured: false).';
  if (status.templatesConfigured === false) return 'No message templates are configured (templatesConfigured: false).';
  return '';
};

const blockedFlagName = (status: WhatsAppMarketingStatus | null): string => {
  if (!status) return '';
  if (status.enabled === false) return 'enabled: false';
  if (status.whatsappConfigured === false) return 'whatsappConfigured: false';
  if (status.templatesConfigured === false) return 'templatesConfigured: false';
  return '';
};

/** Shown at the top of every campaign page: the daily send limit, and a hard-stop banner when the server isn't set up. */
export const WhatsAppStatusBar: React.FC<WhatsAppStatusBarProps> = ({ status, isLoading, hasError, onRetry }) => {
  if (isLoading) {
    return <div className="h-9 bg-stone-100 rounded-xl animate-pulse" />;
  }

  if (!status) {
    return hasError ? (
      <div className="flex items-center justify-between gap-2 px-3.5 py-2 bg-stone-50 border border-stone-200 rounded-xl text-stone-600 text-xs font-sans">
        <span>Could not check WhatsApp status.</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="flex items-center gap-1 font-semibold text-[#561C08] hover:underline shrink-0"
          >
            <RotateCw size={12} /> Retry
          </button>
        )}
      </div>
    ) : null;
  }

  const notSetUp = isExplicitlyNotSetUp(status);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 px-3.5 py-2 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 text-xs font-sans">
        <MessageCircle size={14} className="flex-shrink-0" />
        <span>
          <strong className="font-bold">{status.sentInLast24Hours}</strong> of {status.dailyLimit} used in 24 h
        </span>
      </div>
      {notSetUp && (
        <div
          role="alert"
          className="px-3.5 py-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 text-xs font-sans space-y-1.5"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" />
            <span>WhatsApp campaigns are not set up on the server. {notSetUpReason(status)} Contact the developer.</span>
          </div>
          <p className="pl-[25px] text-[11px] text-rose-800">
            <strong>Why is this blocked?</strong> Server returned {blockedFlagName(status)}. Ask the backend developer to configure WhatsApp on this API ({API_BASE_URL}).
          </p>
        </div>
      )}
    </div>
  );
};

/** True when New / Send controls should be disabled — only for an explicit server "not set up", never for loading/failed/missing. */
export const isWhatsAppBlocked = (status: WhatsAppMarketingStatus | null): boolean => isExplicitlyNotSetUp(status);
