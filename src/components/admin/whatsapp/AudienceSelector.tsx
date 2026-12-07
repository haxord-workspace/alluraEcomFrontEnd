import React, { useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { useAdmin } from '../../../context/AdminContext';
import { readLocal, writeLocal } from '../../../utils/whatsappLocalStore';
import {
  previewWhatsAppAudience,
  whatsappCampaignErrorMessage,
} from '../../../service/whatsappCampaigns';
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

const BREAKDOWN_SEGMENTS: { key: keyof WhatsAppAudiencePreview; label: string; color: string }[] = [
  { key: 'willReceive', label: 'Will receive', color: 'bg-emerald-500' },
  { key: 'noPhone', label: 'No phone', color: 'bg-stone-400' },
  { key: 'optedOutByReply', label: 'Unsubscribed', color: 'bg-rose-400' },
  { key: 'unsupportedCountry', label: 'Unsupported country', color: 'bg-amber-400' },
  { key: 'duplicatePhone', label: 'Share a number', color: 'bg-blue-400' },
];

/** Audience cards with a debounced live /audience-preview count, a breakdown bar and an optional cost estimate. */
export const AudienceSelector: React.FC<AudienceSelectorProps> = ({
  audience,
  onChange,
  dailyLimit,
  sentInLast24Hours,
  onPreviewChange,
}) => {
  const { currentAdmin } = useAdmin();
  const adminId = currentAdmin?.id || '';
  const [preview, setPreview] = useState<WhatsAppAudiencePreview | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [costPerMessage, setCostPerMessage] = useState<string>(() => readLocal(adminId, 'cost-per-message', ''));
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const runPreview = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await previewWhatsAppAudience(audience);
      setPreview(result);
      onPreviewChange?.(result);
    } catch (err) {
      setError(whatsappCampaignErrorMessage(err, 'Could not estimate audience size'));
      setPreview(null);
      onPreviewChange?.(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(runPreview, 500);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(audience)]);

  const remainingToday = Math.max(0, dailyLimit - sentInLast24Hours);
  const rate = Number(costPerMessage);
  const hasRate = costPerMessage.trim() !== '' && !Number.isNaN(rate) && rate >= 0;
  const total = preview
    ? BREAKDOWN_SEGMENTS.reduce((sum, seg) => sum + (preview[seg.key] as number | undefined ?? 0), 0) || 1
    : 1;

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
          <label className="block text-[10px] text-stone-400 mb-1">Days inactive (1–365)</label>
          <input
            type="number"
            min={1}
            max={365}
            value={audience.inactiveDays ?? 30}
            onChange={e => {
              const n = Math.min(365, Math.max(1, Number(e.target.value) || 30));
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
                {preview.willReceive} customers will receive this
              </p>

              {/* Stacked breakdown bar */}
              <div className="flex h-3 rounded-full overflow-hidden mt-2 bg-stone-200">
                {BREAKDOWN_SEGMENTS.map(seg => {
                  const value = (preview[seg.key] as number | undefined) ?? 0;
                  if (value <= 0) return null;
                  return <div key={seg.key} className={seg.color} style={{ width: `${(value / total) * 100}%` }} title={`${seg.label}: ${value}`} />;
                })}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5">
                {BREAKDOWN_SEGMENTS.map(seg => (
                  <span key={seg.key} className="inline-flex items-center gap-1 text-[10px] text-stone-500">
                    <span className={`w-2 h-2 rounded-full ${seg.color}`} />
                    {seg.label}: {(preview[seg.key] as number | undefined) ?? 0}
                  </span>
                ))}
              </div>

              {preview.willReceive > remainingToday && dailyLimit > 0 && (
                <p className="text-amber-700 mt-2">
                  Your WhatsApp limit is {dailyLimit} customers per 24 h. About {remainingToday} customers today, the rest over the next {Math.max(1, Math.ceil(preview.willReceive / dailyLimit))} day(s).
                </p>
              )}
              {preview.willReceive === 0 && (
                <p className="text-rose-700 mt-2">
                  No customers can receive this yet. Customers must turn on WhatsApp offers and have a phone number.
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
    </div>
  );
};
