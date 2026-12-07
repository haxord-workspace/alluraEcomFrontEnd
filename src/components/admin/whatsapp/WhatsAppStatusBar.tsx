import React from 'react';
import { AlertTriangle, MessageCircle } from 'lucide-react';
import type { WhatsAppMarketingStatus } from '../../../types/whatsappCampaign';

interface WhatsAppStatusBarProps {
  status: WhatsAppMarketingStatus | null;
  isLoading?: boolean;
}

/** Shown at the top of every campaign page: the daily send limit, and a hard-stop banner when the server isn't set up. */
export const WhatsAppStatusBar: React.FC<WhatsAppStatusBarProps> = ({ status, isLoading }) => {
  if (isLoading || !status) {
    return (
      <div className="h-9 bg-stone-100 rounded-xl animate-pulse" />
    );
  }

  const notSetUp = status.enabled && (!status.whatsappConfigured || !status.templatesConfigured);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 px-3.5 py-2 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 text-xs font-sans">
        <MessageCircle size={14} className="flex-shrink-0" />
        <span>
          WhatsApp limit: <strong className="font-bold">{status.sentInLast24Hours}</strong> / {status.dailyLimit} customers in the last 24 hours
        </span>
      </div>
      {notSetUp && (
        <div
          role="alert"
          className="flex items-start gap-2.5 px-3.5 py-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 text-xs font-sans"
        >
          <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" />
          <span>WhatsApp campaigns are not set up on the server. Contact the Haxord.</span>
        </div>
      )}
    </div>
  );
};

/** True when New / Send controls should be disabled because the server isn't configured. */
export const isWhatsAppBlocked = (status: WhatsAppMarketingStatus | null): boolean =>
  !status || !status.enabled || !status.whatsappConfigured || !status.templatesConfigured;
