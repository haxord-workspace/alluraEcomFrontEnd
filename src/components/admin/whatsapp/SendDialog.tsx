import React, { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from '../../common/Modal';
import {
  sendWhatsAppCampaign,
  whatsappCampaignErrorMessage,
  whatsappCampaignErrorCode,
} from '../../../service/whatsappCampaigns';
import type { WhatsAppCampaign } from '../../../types/whatsappCampaign';
import { useAdmin } from '../../../context/AdminContext';
import { readLocal } from '../../../utils/whatsappLocalStore';

interface SendDialogProps {
  open: boolean;
  onClose: () => void;
  campaign: WhatsAppCampaign;
  willReceive: number;
  onSent: (campaign: WhatsAppCampaign) => void;
}

const MAX_DAYS_AHEAD = 30;
const PAST_BUFFER_MS = 5 * 60 * 1000; // "now" never fails the "no past" check

/** Converts a <input type="datetime-local"> value to an ISO string carrying the Asia/Kolkata (+05:30) offset. */
const toIstIso = (localValue: string): string => `${localValue}:00+05:30`;

/** Parses a "YYYY-MM-DDTHH:mm" IST wall-clock value into the UTC instant it represents. */
const istLocalToUtcDate = (localValue: string): Date => new Date(`${localValue}:00+05:30`);

const minDateTimeLocal = () => {
  const d = new Date(Date.now() + PAST_BUFFER_MS);
  return d.toISOString().slice(0, 16);
};

const maxDateTimeLocal = () => {
  const d = new Date(Date.now() + MAX_DAYS_AHEAD * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
};

/** Builds a "YYYY-MM-DDTHH:mm" local-input value for IST wall-clock "today/tomorrow at HH:00". */
const istChipValue = (daysAhead: number, hourIst: number): string => {
  const now = new Date();
  const istNowMs = now.getTime() + now.getTimezoneOffset() * 60 * 1000 + 5.5 * 60 * 60 * 1000;
  const istNow = new Date(istNowMs);
  const target = new Date(istNowMs);
  target.setHours(0, 0, 0, 0);
  target.setDate(istNow.getDate() + daysAhead);
  target.setHours(hourIst, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:00`;
};

const formatIstConfirm = (localValue: string): string => {
  if (!localValue) return '';
  const [datePart, timePart] = localValue.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const dateObj = new Date(y, (m || 1) - 1, d || 1);
  const dateStr = dateObj.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const [hh, mm] = (timePart || '00:00').split(':').map(Number);
  const hour12 = hh % 12 === 0 ? 12 : hh % 12;
  const ampm = hh >= 12 ? 'PM' : 'AM';
  return `${dateStr} at ${hour12}:${String(mm).padStart(2, '0')} ${ampm} IST`;
};

/** Confirm dialog for "Send now" and "Schedule", with the exact backend error codes mapped to friendly text. */
export const SendDialog: React.FC<SendDialogProps> = ({ open, onClose, campaign, willReceive, onSent }) => {
  const { currentAdmin } = useAdmin();
  const adminId = currentAdmin?.id || '';
  const [mode, setMode] = useState<'now' | 'schedule'>('now');
  const [scheduledLocal, setScheduledLocal] = useState('');
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [showCustom, setShowCustom] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  const costPerMessage = useMemo(() => {
    const raw = readLocal<string>(adminId, 'cost-per-message', '');
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [adminId]);

  const estimatedCost = costPerMessage != null ? willReceive * costPerMessage : null;

  const now = Date.now();
  const todaySevenPmValue = istChipValue(0, 19);
  const todaySevenPmPassed = istLocalToUtcDate(todaySevenPmValue).getTime() <= now + PAST_BUFFER_MS;

  const chips = useMemo(() => {
    const list: { key: string; label: string; value: string }[] = [];
    if (!todaySevenPmPassed) list.push({ key: 'today-7pm', label: 'Today 7 PM', value: todaySevenPmValue });
    list.push({ key: 'tomorrow-10am', label: 'Tomorrow 10 AM', value: istChipValue(1, 10) });
    list.push({ key: 'tomorrow-7pm', label: 'Tomorrow 7 PM', value: istChipValue(1, 19) });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todaySevenPmPassed]);

  const selectChip = (chip: { key: string; value: string }) => {
    setActiveChip(chip.key);
    setShowCustom(false);
    setScheduledLocal(chip.value);
    setScheduleError(null);
  };

  const selectCustom = () => {
    setActiveChip('custom');
    setShowCustom(true);
  };

  const validateSchedule = (localValue: string): string | null => {
    if (!localValue) return 'Pick a date and time.';
    const target = istLocalToUtcDate(localValue).getTime();
    if (target <= now + PAST_BUFFER_MS) return "That time has already passed — pick a later one.";
    if (target > now + MAX_DAYS_AHEAD * 24 * 60 * 60 * 1000) return `Scheduling is limited to ${MAX_DAYS_AHEAD} days ahead.`;
    return null;
  };

  const handleConfirm = async () => {
    if (mode === 'schedule') {
      const validationError = validateSchedule(scheduledLocal);
      if (validationError) {
        setScheduleError(validationError);
        return;
      }
    }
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
          {estimatedCost != null && (
            <> {' '}Estimated cost: <span className="font-semibold text-[#561C08]">₹{estimatedCost.toLocaleString('en-IN')}</span>.</>
          )}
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
            <label className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
              Send at (IST)
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {chips.map(chip => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => selectChip(chip)}
                  className={`px-2.5 py-1.5 min-h-[32px] text-[11px] font-sans font-semibold rounded-full border ${
                    activeChip === chip.key ? 'bg-[#561C08] text-white border-[#561C08]' : 'border-stone-200 text-stone-600 hover:border-stone-400'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
              <button
                type="button"
                onClick={selectCustom}
                className={`px-2.5 py-1.5 min-h-[32px] text-[11px] font-sans font-semibold rounded-full border ${
                  activeChip === 'custom' ? 'bg-[#561C08] text-white border-[#561C08]' : 'border-stone-200 text-stone-600 hover:border-stone-400'
                }`}
              >
                Custom
              </button>
            </div>

            {showCustom && (
              <input
                id="send-schedule-at"
                type="datetime-local"
                value={scheduledLocal}
                min={minDateTimeLocal()}
                max={maxDateTimeLocal()}
                onChange={e => {
                  setScheduledLocal(e.target.value);
                  setScheduleError(null);
                }}
                style={{ fontSize: 16 }}
                className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
              />
            )}
            <p className="text-[10px] text-allura-muted mt-1">Up to {MAX_DAYS_AHEAD} days ahead.</p>
            {scheduleError && <p className="text-xs text-rose-600 font-sans mt-1">{scheduleError}</p>}
            {!scheduleError && scheduledLocal && (
              <p className="text-xs font-sans font-semibold text-[#561C08] mt-2">
                Will send on {formatIstConfirm(scheduledLocal)}.
              </p>
            )}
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
