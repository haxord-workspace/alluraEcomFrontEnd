import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { Modal } from '../../common/Modal';
import {
  getWhatsAppStatus,
  previewWhatsAppAudience,
  sendWhatsAppCampaign,
  whatsappCampaignDisplayMessage,
  whatsappCampaignErrorCode,
  whatsappCampaignErrorMessage,
} from '../../../service/whatsappCampaigns';
import type { WhatsAppAudiencePreview, WhatsAppCampaign } from '../../../types/whatsappCampaign';
import { useAdmin } from '../../../context/AdminContext';
import { readLocal } from '../../../utils/whatsappLocalStore';

interface SendDialogProps {
  open: boolean;
  onClose: () => void;
  campaign: WhatsAppCampaign;
  /** Earlier count shown on the form page (optional). Used only to show "Customer count updated." */
  previousWillReceive?: number;
  dailyLimit?: number;
  sentInLast24Hours?: number;
  onSent: (campaign: WhatsAppCampaign) => void;
}

const MAX_DAYS_AHEAD = 30;
const PAST_BUFFER_MS = 5 * 60 * 1000; // "now" never fails the "no past" check
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Breakdown rows shown when willReceive === 0; any row at 0 is hidden. */
const ZERO_BREAKDOWN_ROWS: { key: keyof WhatsAppAudiencePreview; text: (n: number) => string }[] = [
  { key: 'notOptedIn', text: n => `${n} haven't opted in to WhatsApp offers` },
  { key: 'noPhone', text: n => `${n} have no phone number on file` },
  { key: 'optedOutByReply', text: n => `${n} replied STOP on WhatsApp` },
  { key: 'unsupportedCountry', text: n => `${n} US (+1) numbers: Meta doesn't deliver offers there` },
  { key: 'duplicatePhone', text: n => `${n} share a number with another account (messaged once)` },
];

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Converts a UTC instant (ms) to a "YYYY-MM-DDTHH:mm" wall-clock string in Asia/Kolkata (+05:30). */
const utcMsToIstLocal = (utcMs: number): string => {
  const ist = new Date(utcMs + IST_OFFSET_MS);
  return `${ist.getUTCFullYear()}-${pad2(ist.getUTCMonth() + 1)}-${pad2(ist.getUTCDate())}T${pad2(ist.getUTCHours())}:${pad2(ist.getUTCMinutes())}`;
};

/** Converts a <input type="datetime-local"> value to an ISO string carrying the Asia/Kolkata (+05:30) offset. */
const toIstIso = (localValue: string): string => `${localValue}:00+05:30`;

/** Parses a "YYYY-MM-DDTHH:mm" IST wall-clock value into the UTC instant it represents. */
const istLocalToUtcDate = (localValue: string): Date => new Date(`${localValue}:00+05:30`);

const minDateTimeLocal = () => utcMsToIstLocal(Date.now() + PAST_BUFFER_MS);

const maxDateTimeLocal = () => utcMsToIstLocal(Date.now() + MAX_DAYS_AHEAD * 24 * 60 * 60 * 1000);

/** Builds a "YYYY-MM-DDTHH:mm" local-input value for IST wall-clock "today/tomorrow at HH:00". */
const istChipValue = (daysAhead: number, hourIst: number): string => {
  const istNow = new Date(Date.now() + IST_OFFSET_MS);
  const targetUtc = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate() + daysAhead,
    hourIst,
    0,
    0,
    0
  );
  const targetIst = new Date(targetUtc);
  return `${targetIst.getUTCFullYear()}-${pad2(targetIst.getUTCMonth() + 1)}-${pad2(targetIst.getUTCDate())}T${pad2(targetIst.getUTCHours())}:00`;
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
  return `${dateStr} at ${hour12}:${pad2(mm)} ${ampm} IST`;
};

/** Confirm dialog for "Send now" and "Schedule", fetching a live /audience-preview count every time it opens. */
export const SendDialog: React.FC<SendDialogProps> = ({
  open,
  onClose,
  campaign,
  previousWillReceive,
  dailyLimit: dailyLimitProp,
  sentInLast24Hours: sentInLast24HoursProp,
  onSent,
}) => {
  const { currentAdmin } = useAdmin();
  const adminId = currentAdmin?.id || '';

  const [mode, setMode] = useState<'now' | 'schedule'>('now');
  const [scheduledLocal, setScheduledLocal] = useState('');
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [showCustom, setShowCustom] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  const [preview, setPreview] = useState<WhatsAppAudiencePreview | undefined>(undefined);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const [fetchedStatus, setFetchedStatus] = useState<{ dailyLimit: number; sentInLast24Hours: number } | null>(null);

  const effectiveDailyLimit = dailyLimitProp ?? fetchedStatus?.dailyLimit;
  const effectiveSent24h = sentInLast24HoursProp ?? fetchedStatus?.sentInLast24Hours ?? 0;

  const audienceKey = JSON.stringify({
    type: campaign.audience?.type || 'ALL',
    inactiveDays: campaign.audience?.inactiveDays,
    signedUpAfter: campaign.audience?.signedUpAfter,
  });

  const loadPreview = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoadingPreview(true);
    setPreviewError(null);
    setPreview(undefined);
    try {
      const result = await previewWhatsAppAudience({
        type: campaign.audience?.type || 'ALL',
        inactiveDays: campaign.audience?.inactiveDays,
        signedUpAfter: campaign.audience?.signedUpAfter,
      });
      if (requestId !== requestIdRef.current) return;
      setPreview(result);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setPreview(undefined);
      setPreviewError(whatsappCampaignErrorMessage(err, 'Could not check audience size.'));
    } finally {
      if (requestId === requestIdRef.current) setIsLoadingPreview(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audienceKey]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setScheduleError(null);
    void loadPreview();
    if (dailyLimitProp == null || sentInLast24HoursProp == null) {
      getWhatsAppStatus()
        .then(s => setFetchedStatus({ dailyLimit: s.dailyLimit, sentInLast24Hours: s.sentInLast24Hours }))
        .catch(() => setFetchedStatus(null));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, audienceKey]);

  const liveWillReceive = preview?.willReceive;
  const countUpdated =
    liveWillReceive !== undefined &&
    previousWillReceive !== undefined &&
    liveWillReceive !== previousWillReceive;

  const costPerMessage = useMemo(() => {
    const raw = readLocal<string>(adminId, 'cost-per-message', '');
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [adminId]);

  const estimatedCost =
    costPerMessage != null && liveWillReceive !== undefined ? liveWillReceive * costPerMessage : null;

  const remainingToday =
    effectiveDailyLimit != null && effectiveDailyLimit > 0
      ? Math.max(0, effectiveDailyLimit - effectiveSent24h)
      : null;

  const exceedsDailyLimit =
    liveWillReceive !== undefined &&
    remainingToday !== null &&
    effectiveDailyLimit != null &&
    effectiveDailyLimit > 0 &&
    liveWillReceive > remainingToday;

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
    if (Number.isNaN(target)) return 'Pick a valid date and time.';
    const currentNow = Date.now();
    if (target <= currentNow) return "That time has already passed (IST) — pick a later one.";
    if (target > currentNow + MAX_DAYS_AHEAD * 24 * 60 * 60 * 1000) {
      return `Scheduling is limited to ${MAX_DAYS_AHEAD} days ahead.`;
    }
    return null;
  };

  const canSendNowOrSchedule = !isLoadingPreview && !previewError && liveWillReceive !== undefined && liveWillReceive > 0;

  const handleConfirm = async () => {
    if (!canSendNowOrSchedule) return;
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
      if (code === 'CAMPAIGN_ALREADY_LAUNCHED') {
        setError("This campaign's status changed. Refreshing…");
        setTimeout(() => window.location.reload(), 1200);
      } else {
        setError(whatsappCampaignDisplayMessage(err, 'Could not send this campaign.'));
      }
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} isBusy={isSending} size="sm" labelledBy="send-dialog-title">
      <div className="p-6 space-y-4">
        <h3 id="send-dialog-title" className="font-serif text-xl text-allura-text">Send campaign</h3>

        {isLoadingPreview ? (
          <div className="flex items-center gap-2 text-xs text-allura-muted font-sans py-1">
            <Loader2 size={14} className="animate-spin shrink-0" />
            <span>Checking how many customers will receive this...</span>
          </div>
        ) : previewError ? (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-2 text-xs font-sans">
            <p className="text-rose-700">{previewError}</p>
            <button
              type="button"
              onClick={() => void loadPreview()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg border border-rose-300 bg-white text-rose-800 font-semibold hover:bg-rose-50"
            >
              <RefreshCw size={12} /> Retry
            </button>
          </div>
        ) : liveWillReceive === 0 && preview ? (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-1.5 text-xs font-sans">
            <p className="font-semibold text-rose-800">No customers can receive this yet.</p>
            <ul className="space-y-0.5 text-rose-700 text-[11px]">
              {ZERO_BREAKDOWN_ROWS.map(row => {
                const value = (preview[row.key] as number | undefined) ?? 0;
                if (value <= 0) return null;
                return <li key={row.key}>{row.text(value)}</li>;
              })}
            </ul>
          </div>
        ) : liveWillReceive !== undefined ? (
          <div className="space-y-1.5">
            <p className="text-xs text-allura-muted font-sans leading-relaxed">
              Send '{campaign.name}' to {liveWillReceive} customer{liveWillReceive === 1 ? '' : 's'} on WhatsApp? Meta charges for each marketing message. This can't be undone.
              {estimatedCost != null && (
                <> {' '}Estimated cost: <span className="font-semibold text-[#561C08]">₹{estimatedCost.toLocaleString('en-IN')}</span>.</>
              )}
            </p>
            {countUpdated && (
              <p className="text-[11px] font-sans text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                Customer count updated.
              </p>
            )}
            {exceedsDailyLimit && effectiveDailyLimit != null && remainingToday !== null && (
              <p className="text-[11px] font-sans text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                Sending will pause at your daily limit ({effectiveDailyLimit}/24 h). About {remainingToday} today, the rest over the next {Math.max(1, Math.ceil(liveWillReceive / effectiveDailyLimit))} day(s).
              </p>
            )}
          </div>
        ) : null}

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
            disabled={!canSendNowOrSchedule}
            className={`flex-1 min-h-[44px] px-3 py-2 text-xs font-sans font-semibold rounded-lg border disabled:opacity-50 ${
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
            <p className="text-[10px] text-allura-muted mt-1">Up to {MAX_DAYS_AHEAD} days ahead (IST).</p>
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
            disabled={isSending || !canSendNowOrSchedule || (mode === 'schedule' && !scheduledLocal)}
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
