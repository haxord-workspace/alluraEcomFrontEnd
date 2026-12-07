import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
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

const OPTIONS: { type: WhatsAppAudience['type']; label: string }[] = [
  { type: 'ALL', label: 'All opted-in customers' },
  { type: 'PURCHASED', label: 'Customers who ordered before' },
  { type: 'NEVER_PURCHASED', label: 'Customers who never ordered' },
  { type: 'INACTIVE', label: 'No order in the last [N] days' },
];

/** Audience radio group with a debounced live /audience-preview count. */
export const AudienceSelector: React.FC<AudienceSelectorProps> = ({
  audience,
  onChange,
  dailyLimit,
  sentInLast24Hours,
  onPreviewChange,
}) => {
  const [preview, setPreview] = useState<WhatsAppAudiencePreview | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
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
    }, 500);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(audience)]);

  const remainingToday = Math.max(0, dailyLimit - sentInLast24Hours);

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        {OPTIONS.map(opt => (
          <label key={opt.type} className="flex items-center gap-2.5 text-xs font-sans text-stone-700 min-h-[44px]">
            <input
              type="radio"
              name="whatsapp-audience"
              checked={audience.type === opt.type}
              onChange={() => onChange({ type: opt.type, signedUpAfter: audience.signedUpAfter })}
              className="w-4 h-4"
            />
            <span>{opt.label}</span>
          </label>
        ))}
        {audience.type === 'INACTIVE' && (
          <div className="pl-7">
            <label className="block text-[10px] text-stone-400 mb-1">Days inactive</label>
            <input
              type="number"
              min={1}
              value={audience.inactiveDays ?? 30}
              onChange={e => onChange({ ...audience, inactiveDays: Number(e.target.value) || 30 })}
              style={{ fontSize: 16 }}
              className="w-28 p-2 bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-stone-800"
            />
          </div>
        )}
      </div>

      <div>
        <label className="block text-[10px] text-stone-400 mb-1">Signed up after (optional)</label>
        <input
          type="date"
          value={audience.signedUpAfter || ''}
          onChange={e => onChange({ ...audience, signedUpAfter: e.target.value || undefined })}
          style={{ fontSize: 16 }}
          className="w-full max-w-[200px] p-2 bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-stone-800"
        />
      </div>

      <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 space-y-1 text-xs font-sans">
        {isLoading ? (
          <span className="inline-flex items-center gap-1.5 text-stone-500">
            <Loader2 size={12} className="animate-spin" /> Estimating audience…
          </span>
        ) : error ? (
          <span className="text-rose-600">{error}</span>
        ) : preview ? (
          <>
            <p className={`font-semibold ${preview.willReceive === 0 ? 'text-rose-700' : 'text-stone-900'}`}>
              {preview.willReceive} customers will receive this
            </p>
            <p className="text-stone-400">
              {preview.noPhone} without phone · {preview.optedOutByReply} unsubscribed · {preview.duplicatePhone} share a number
            </p>
            {preview.willReceive > remainingToday && (
              <p className="text-amber-700">
                Your WhatsApp limit is {dailyLimit} customers per 24 h. The rest will be sent automatically over the next days.
              </p>
            )}
            {preview.willReceive === 0 && (
              <p className="text-rose-700">
                No customers can receive this yet. Customers must turn on WhatsApp offers and have a phone number.
              </p>
            )}
          </>
        ) : (
          <span className="text-stone-400">—</span>
        )}
      </div>
    </div>
  );
};
