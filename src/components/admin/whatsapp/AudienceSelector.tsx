import React, { useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, Bug, Copy, Check } from 'lucide-react';
import { useAdmin } from '../../../context/AdminContext';
import { readLocal, writeLocal } from '../../../utils/whatsappLocalStore';
import {
  previewWhatsAppAudience,
  whatsappCampaignErrorMessage,
} from '../../../service/whatsappCampaigns';
import type { WhatsAppAudiencePreviewDebugInfo } from '../../../service/whatsappCampaigns';
import type { WhatsAppAudience, WhatsAppAudiencePreview } from '../../../types/whatsappCampaign';

interface AudienceSelectorProps {
  audience: WhatsAppAudience;
  onChange: (audience: WhatsAppAudience) => void;
  dailyLimit: number;
  sentInLast24Hours: number;
  /** Lets the parent know the latest live count, to drive the Send confirm text / disabled state. */
  onPreviewChange?: (preview: WhatsAppAudiencePreview | null) => void;
}

const OPTIONS: { type: WhatsAppAudience['type']; label: string; description: string }[] = [
  { type: 'ALL', label: 'All opted-in customers', description: 'Every customer who has WhatsApp offers turned on.' },
  { type: 'PURCHASED', label: 'Customers who ordered before', description: 'Anyone with at least one past order.' },
  { type: 'NEVER_PURCHASED', label: 'Customers who never ordered', description: 'Signed up but never placed an order yet.' },
  { type: 'INACTIVE', label: 'No order in the last N days', description: "Hasn't ordered recently — a win-back nudge." },
];

/** Stacked bar + legend: every piece of `matched`, in order, willReceive included. */
const BAR_SEGMENTS: { key: keyof WhatsAppAudiencePreview; legendLabel: string; color: string }[] = [
  { key: 'willReceive', legendLabel: 'Will receive', color: 'bg-emerald-500' },
  { key: 'notOptedIn', legendLabel: 'Not opted in', color: 'bg-stone-400' },
  { key: 'noPhone', legendLabel: 'No phone', color: 'bg-stone-300' },
  { key: 'optedOutByReply', legendLabel: 'Replied STOP', color: 'bg-rose-400' },
  { key: 'unsupportedCountry', legendLabel: 'US (+1) numbers', color: 'bg-amber-400' },
  { key: 'duplicatePhone', legendLabel: 'Shared number', color: 'bg-blue-400' },
];

/** Textual breakdown rows (willReceive is the headline, not a row here); any row at 0 is hidden. */
const BREAKDOWN_ROWS: { key: keyof WhatsAppAudiencePreview; text: (n: number) => string }[] = [
  { key: 'notOptedIn', text: n => `${n} haven't opted in to WhatsApp offers` },
  { key: 'noPhone', text: n => `${n} have no phone number on file` },
  { key: 'optedOutByReply', text: n => `${n} replied STOP on WhatsApp` },
  { key: 'unsupportedCountry', text: n => `${n} US (+1) numbers: Meta doesn't deliver offers there` },
  { key: 'duplicatePhone', text: n => `${n} share a number with another account (messaged once)` },
];

/** Audience cards with a debounced live /audience-preview count, a breakdown bar and an optional cost estimate. */
export const AudienceSelector: React.FC<AudienceSelectorProps> = ({
  audience,
  onChange,
  dailyLimit,
  sentInLast24Hours,
  onPreviewChange,
}) => {
  const { currentAdmin, realRole } = useAdmin();
  const adminId = currentAdmin?.id || '';
  const [preview, setPreview] = useState<WhatsAppAudiencePreview | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [costPerMessage, setCostPerMessage] = useState<string>(() => readLocal(adminId, 'cost-per-message', ''));
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Super-Admin-only debug panel (STEP 3): the exact last request/response, never shown to other roles.
  const [debugInfo, setDebugInfo] = useState<WhatsAppAudiencePreviewDebugInfo | null>(null);
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugCopied, setDebugCopied] = useState(false);
  // Guards a stale, slower-to-resolve request from overwriting a newer one's result.
  const requestIdRef = useRef(0);

  const runPreview = async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const result = await previewWhatsAppAudience(audience, info => {
        if (requestId === requestIdRef.current) setDebugInfo(info);
      });
      if (requestId !== requestIdRef.current) return; // a newer request already landed
      setPreview(result);
      onPreviewChange?.(result);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(whatsappCampaignErrorMessage(err, 'Could not estimate audience size'));
      setPreview(null);
      onPreviewChange?.(null);
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(runPreview, 400);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(audience)]);

  const remainingToday = Math.max(0, dailyLimit - sentInLast24Hours);
  const rate = Number(costPerMessage);
  const hasRate = costPerMessage.trim() !== '' && !Number.isNaN(rate) && rate >= 0;
  const total = preview
    ? BAR_SEGMENTS.reduce((sum, seg) => sum + (preview[seg.key] as number | undefined ?? 0), 0) || 1
    : 1;
  // Dev sanity check (Super Admin debug only): does matched equal the sum of its parts?
  const countersSum = preview
    ? (preview.willReceive ?? 0) +
      (preview.notOptedIn ?? 0) +
      (preview.noPhone ?? 0) +
      (preview.optedOutByReply ?? 0) +
      (preview.unsupportedCountry ?? 0) +
      (preview.duplicatePhone ?? 0)
    : 0;
  const countersAddUp = preview?.matched != null ? countersSum === preview.matched : null;

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 gap-2">
        {OPTIONS.map(opt => (
          <button
            key={opt.type}
            type="button"
            onClick={() => onChange({ type: opt.type, signedUpAfter: audience.signedUpAfter, inactiveDays: opt.type === 'INACTIVE' ? (audience.inactiveDays ?? 30) : undefined })}
            className={`text-left min-h-[64px] p-3 rounded-xl border transition-colors ${
              audience.type === opt.type ? 'border-[#561C08] bg-[#561C08]/5' : 'border-stone-200 hover:bg-stone-50'
            }`}
          >
            <p className="text-xs font-sans font-semibold text-stone-900">{opt.label}</p>
            <p className="text-[10px] text-stone-500 mt-0.5">{opt.description}</p>
          </button>
        ))}
      </div>

      {audience.type === 'INACTIVE' && (
        <div>
          <label className="block text-[10px] text-stone-400 mb-1">Days inactive (1–3650)</label>
          <input
            type="number"
            min={1}
            max={3650}
            value={audience.inactiveDays ?? 30}
            onChange={e => {
              const n = Math.min(3650, Math.max(1, Number(e.target.value) || 30));
              onChange({ ...audience, inactiveDays: n });
            }}
            style={{ fontSize: 16 }}
            className="w-28 min-h-[44px] p-2 bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-stone-800"
          />
        </div>
      )}

      <div>
        <label className="block text-[10px] text-stone-400 mb-1">Signed up after (optional)</label>
        <input
          type="date"
          value={audience.signedUpAfter || ''}
          onChange={e => onChange({ ...audience, signedUpAfter: e.target.value || undefined })}
          style={{ fontSize: 16 }}
          className="w-full max-w-[200px] min-h-[44px] p-2 bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-stone-800"
        />
      </div>

      <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 space-y-2 text-xs font-sans">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-stone-700">Matched audience</span>
          <button
            type="button"
            onClick={runPreview}
            disabled={isLoading}
            aria-label="Refresh audience count"
            className="inline-flex items-center gap-1 text-[11px] text-stone-500 hover:text-stone-900 min-h-[32px] px-1 disabled:opacity-50"
          >
            <RefreshCw size={12} className={isLoading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        <div aria-live="polite">
          {isLoading ? (
            <span className="inline-flex items-center gap-1.5 text-stone-500">
              <Loader2 size={12} className="animate-spin" /> Estimating audience…
            </span>
          ) : error ? (
            <span className="text-rose-600">{error}</span>
          ) : preview ? (
            <>
              <p className={`font-semibold text-sm ${preview.willReceive === 0 ? 'text-rose-700' : 'text-stone-900'}`}>
                {preview.willReceive} customer{preview.willReceive === 1 ? '' : 's'} will receive this
              </p>
              {preview.matched != null && (
                <p className="text-[11px] text-stone-500">Matched {preview.matched} active customers</p>
              )}

              {/* Stacked breakdown bar */}
              <div className="flex h-3 rounded-full overflow-hidden mt-2 bg-stone-200">
                {BAR_SEGMENTS.map(seg => {
                  const value = (preview[seg.key] as number | undefined) ?? 0;
                  if (value <= 0) return null;
                  return <div key={seg.key} className={seg.color} style={{ width: `${(value / total) * 100}%` }} title={`${seg.legendLabel}: ${value}`} />;
                })}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5">
                {BAR_SEGMENTS.map(seg => {
                  const value = (preview[seg.key] as number | undefined) ?? 0;
                  if (value <= 0) return null;
                  return (
                    <span key={seg.key} className="inline-flex items-center gap-1 text-[10px] text-stone-500">
                      <span className={`w-2 h-2 rounded-full ${seg.color}`} />
                      {seg.legendLabel}: {value}
                    </span>
                  );
                })}
              </div>

              {/* Textual breakdown rows — hidden when their count is 0 */}
              <ul className="mt-2 space-y-0.5">
                {BREAKDOWN_ROWS.map(row => {
                  const value = (preview[row.key] as number | undefined) ?? 0;
                  if (value <= 0) return null;
                  return (
                    <li key={row.key} className="text-[11px] text-stone-500">
                      {row.text(value)}
                    </li>
                  );
                })}
              </ul>

              {preview.willReceive > remainingToday && dailyLimit > 0 && (
                <p className="text-amber-700 mt-2">
                  Sending will pause at your daily limit and continue automatically after 24 hours. Your WhatsApp limit is {dailyLimit} customers per 24 h. About {remainingToday} today, the rest over the next {Math.max(1, Math.ceil(preview.willReceive / dailyLimit))} day(s).
                </p>
              )}
              {preview.willReceive === 0 && (
                <p className="text-rose-700 mt-2">
                  {(preview.notOptedIn ?? 0) > 0
                    ? `No one can receive this yet. ${preview.notOptedIn} customer${preview.notOptedIn === 1 ? '' : 's'} haven't opted in to WhatsApp offers.`
                    : (preview.noPhone ?? 0) > 0
                    ? `No one can receive this yet. ${preview.noPhone} customer${preview.noPhone === 1 ? '' : 's'} have no phone number on file.`
                    : 'No customers can receive this yet. Customers must turn on WhatsApp offers and have a phone number.'}
                </p>
              )}
              {hasRate && (
                <p className="text-stone-600 mt-2 font-medium">
                  Estimated cost: ₹{(preview.willReceive * rate).toLocaleString('en-IN')}
                </p>
              )}
            </>
          ) : (
            <span className="text-stone-400">—</span>
          )}
        </div>

        <div className="pt-2 border-t border-stone-200 flex items-center gap-2">
          <label htmlFor="wa-cost-per-message" className="text-[10px] text-stone-400 whitespace-nowrap">Cost per message (₹)</label>
          <input
            id="wa-cost-per-message"
            type="number"
            min={0}
            step="0.01"
            value={costPerMessage}
            onChange={e => {
              setCostPerMessage(e.target.value);
              writeLocal(adminId, 'cost-per-message', e.target.value);
            }}
            placeholder="not set"
            style={{ fontSize: 16 }}
            className="w-24 min-h-[36px] px-2 py-1 bg-white border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-stone-800"
          />
        </div>
      </div>

      {realRole === 'SUPER_ADMIN' && (
        <div className="border border-stone-200 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setDebugOpen(o => !o)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 min-h-[36px] text-[11px] font-sans font-semibold text-stone-500 hover:bg-stone-50"
          >
            <span className="inline-flex items-center gap-1.5"><Bug size={12} /> Debug (Super Admin only)</span>
            <span className="text-stone-400">{debugOpen ? 'Hide' : 'Show'}</span>
          </button>
          {debugOpen && (
            <div className="px-3 pb-3 space-y-2 text-xs font-sans">
              {!debugInfo ? (
                <p className="text-stone-400">No audience-preview request has been made yet.</p>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className={`font-semibold ${debugInfo.isError ? 'text-rose-600' : 'text-stone-700'}`}>
                      POST /admin/whatsapp-marketing/audience-preview — {debugInfo.status ?? 'network error'}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(JSON.stringify(debugInfo, null, 2));
                        setDebugCopied(true);
                        setTimeout(() => setDebugCopied(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-stone-500 hover:text-stone-900"
                    >
                      {debugCopied ? <Check size={12} /> : <Copy size={12} />} {debugCopied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase font-bold text-stone-400 mb-1">Request body</p>
                    <pre className="bg-stone-50 border border-stone-200 rounded-lg p-2 overflow-x-auto text-[11px]">
                      {JSON.stringify(debugInfo.requestBody, null, 2)}
                    </pre>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase font-bold text-stone-400 mb-1">Raw response</p>
                    <pre className="bg-stone-50 border border-stone-200 rounded-lg p-2 overflow-x-auto text-[11px] max-h-48 overflow-y-auto">
                      {JSON.stringify(debugInfo.raw, null, 2)}
                    </pre>
                  </div>
                  {countersAddUp != null && (
                    <p className={countersAddUp ? 'text-emerald-700' : 'text-rose-600'}>
                      Counters add up: {countersAddUp ? 'yes' : 'no'} (sum {countersSum} vs matched {preview?.matched})
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
