import React from 'react';
import { StatusBadge } from '../../common/StatusBadge';
import type { WhatsAppCampaign } from '../../../types/whatsappCampaign';

const formatDateTime = (value?: string | null) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
};

interface CampaignStatusBadgeProps {
  campaign: Pick<WhatsAppCampaign, 'status' | 'scheduledAt' | 'pausedUntil' | 'lastError'>;
  size?: 'sm' | 'md';
}

/** Status pill plus the one-line detail the spec calls for per status (scheduledAt, pausedUntil, lastError). */
export const CampaignStatusBadge: React.FC<CampaignStatusBadgeProps> = ({ campaign, size = 'sm' }) => {
  const { status, scheduledAt, pausedUntil, lastError } = campaign;

  return (
    <div className="space-y-1">
      <span title={status === 'FAILED' ? lastError || undefined : undefined}>
        <StatusBadge status={status} size={size} />
      </span>
      {status === 'SCHEDULED' && scheduledAt && (
        <p className="text-[10px] text-stone-500 font-sans">{formatDateTime(scheduledAt)}</p>
      )}
      {status === 'SENDING' && pausedUntil && (
        <p className="text-[10px] text-amber-700 font-sans">Paused until {formatDateTime(pausedUntil)}</p>
      )}
    </div>
  );
};
