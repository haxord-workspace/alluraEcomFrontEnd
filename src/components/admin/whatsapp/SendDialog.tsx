import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from '../../common/Modal';
import {
  sendWhatsAppCampaign,
  whatsappCampaignErrorMessage,
  whatsappCampaignErrorCode,
} from '../../../service/whatsappCampaigns';
import type { WhatsAppCampaign } from '../../../types/whatsappCampaign';

interface SendDialogProps {
  open: boolean;
  onClose: () => void;
  campaign: WhatsAppCampaign;
  willReceive: number;
  onSent: (campaign: WhatsAppCampaign) => void;
}

const MAX_DAYS_AHEAD = 30;

/** Converts a <input type="datetime-local"> value to an ISO string carrying the Asia/Kolkata (+05:30) offset. */
const toIstIso = (localValue: string): string => {
  // localValue: "YYYY-MM-DDTHH:mm" — treat it as already being IST wall-clock time.
  return `${localValue}:00+05:30`;
};

const minDateTimeLocal = () => {
  const d = new Date(Date.now() + 5 * 60 * 1000); // small buffer so "now" never fails the "no past" check
  return d.toISOString().slice(0, 16);
};

const maxDateTimeLocal = () => {
  const d = new Date(Date.now() + MAX_DAYS_AHEAD * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
};

/** Confirm dialog for "Send now" and "Schedule", with the exact backend error codes mapped to friendly text. */
export const SendDialog: React.FC<SendDialogProps> = ({ open, onClose, campaign, willReceive, onSent }) => {
  const [mode, setMode] = useState<'now' | 'schedule'>('now');
  const [scheduledLocal, setScheduledLocal] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    setIsSending(true);
    setError(null);
    try {
      const scheduledAt = mode === 'schedule' && scheduledLocal ? toIstIso(scheduledLocal) : undefined;
      const updated = await sendWhatsAppCampaign(campaign.id, scheduledAt);
      onSent(updated);
      onClose();
    } catch (err) {
      const code = whatsappCampaignErrorCode(err);
      if (code === 'EMPTY_AUDIENCE') {
        setError('No customers can receive this yet.');
      } else if (code === 'TEMPLATE_NOT_APPROVED') {
        setError('Waiting for Meta approval.');
      } else if (code === 'CAMPAIGN_ALREADY_LAUNCHED') {
        setError('This campaign was already launched. Refreshing…');
        setTimeout(() => window.location.reload(), 1200);
      } else if (code === 'WHATSAPP_MARKETING_DISABLED' || code === 'WHATSAPP_NOT_CONFIGURED') {
        setError('Campaigns are turned off on the server.');
      } else {
        setError(whatsappCampaignErrorMessage(err, 'Could not send this campaign.'));
      }
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} isBusy={isSending} size="sm" labelledBy="send-dialog-title">
      <div className="p-6 space-y-4">
        <h3 id="send-dialog-title" className="font-serif text-xl text-allura-text">Send campaign</h3>

        <p className="text-xs text-allura-muted font-sans leading-relaxed">
          Send "{campaign.name}" to {willReceive} customers on WhatsApp? Meta charges for each marketing message. This can't be undone.
        </p>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setMode('now')}
            className={`flex-1 min-h-[44px] px-3 py-2 text-xs font-sans font-semibold rounded-lg border ${
              mode === 'now' ? 'bg-[#561C08] text-white border-[#561C08]' : 'border-stone-200 text-stone-600'
            }`}
          >
            Send now
          </button>
          <button
            type="button"
            onClick={() => setMode('schedule')}
            className={`flex-1 min-h-[44px] px-3 py-2 text-xs font-sans font-semibold rounded-lg border ${
              mode === 'schedule' ? 'bg-[#561C08] text-white border-[#561C08]' : 'border-stone-200 text-stone-600'
            }`}
          >
            Schedule
          </button>
        </div>

        {mode === 'schedule' && (
          <div>
            <label htmlFor="send-schedule-at" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
              Send at (IST)
            </label>
            <input
              id="send-schedule-at"
              type="datetime-local"
              value={scheduledLocal}
              min={minDateTimeLocal()}
              max={maxDateTimeLocal()}
              onChange={e => setScheduledLocal(e.target.value)}
              style={{ fontSize: 16 }}
              className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
            />
            <p className="text-[10px] text-allura-muted mt-1">Up to {MAX_DAYS_AHEAD} days ahead.</p>
          </div>
        )}

        {error && <p className="text-xs text-rose-600 font-sans">{error}</p>}

        <div className="flex items-center justify-end gap-3 pt-2 sticky bottom-0 bg-allura-card">
          <button
            type="button"
            onClick={onClose}
            disabled={isSending}
            className="px-4 py-2.5 min-h-[44px] text-xs font-sans font-semibold text-allura-muted hover:text-allura-text border border-allura-border rounded-lg"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSending || (mode === 'schedule' && !scheduledLocal) || willReceive === 0}
            className="px-5 py-2.5 min-h-[44px] text-xs font-sans font-bold uppercase tracking-wider bg-[#561C08] hover:bg-[#561C08]/90 text-white rounded-lg disabled:opacity-50 flex items-center gap-2"
          >
            {isSending && <Loader2 size={13} className="animate-spin" />}
            Send
          </button>
        </div>
      </div>
    </Modal>
  );
};
