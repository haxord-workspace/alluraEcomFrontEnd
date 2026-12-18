import React from 'react';
import type { WhatsAppTemplate } from '../../../types/whatsappCampaign';

interface TemplatePickerProps {
  templates: WhatsAppTemplate[];
  selectedName: string;
  onSelect: (template: WhatsAppTemplate) => void;
  onRefresh: () => void;
  isLoading?: boolean;
  isRefreshing?: boolean;
  disabled?: boolean;
}

const approvalLabel = (status: string) => {
  const s = status.toUpperCase();
  if (s === 'APPROVED') return 'Approved';
  if (s === 'PENDING') return 'In review';
  if (s === 'REJECTED') return 'Rejected';
  return status;
};

const approvalBadgeClass = (status: string) => {
  const s = status.toUpperCase();
  if (s === 'APPROVED') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (s === 'PENDING') return 'bg-amber-50 text-amber-800 border-amber-200';
  if (s === 'REJECTED') return 'bg-rose-50 text-rose-700 border-rose-200';
  return 'bg-stone-100 text-stone-600 border-stone-200';
};

/** "cart_abandoned_v2" -> "Cart Abandoned V2" */
const friendlyTitle = (name: string): string =>
  name
    .split(/[_-]+/)
    .filter(Boolean)
    .map(word => (word.length <= 2 ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');

const describeTemplate = (t: WhatsAppTemplate): string => {
  const parts: string[] = [];
  if (t.header?.format === 'IMAGE') parts.push('Image header');
  else if (t.header?.format === 'TEXT') parts.push('Text header');
  else parts.push('Text only');
  if (t.buttons?.length) parts.push(`${t.buttons.length} button${t.buttons.length > 1 ? 's' : ''}`);
  if (t.language) parts.push(t.language);
  return parts.join(' • ');
};

/** Text-only message layout cards from GET /templates. */
export const TemplatePicker: React.FC<TemplatePickerProps> = ({
  templates,
  selectedName,
  onSelect,
  onRefresh,
  isLoading,
  isRefreshing,
  disabled,
}) => {
  const sorted = [...templates].sort((a, b) => {
    const rank = (t: WhatsAppTemplate) =>
      t.status.toUpperCase() === 'APPROVED' ? 0 : t.status.toUpperCase() === 'PENDING' ? 1 : 2;
    return rank(a) - rank(b);
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] uppercase font-bold text-stone-500">Choose a message layout</p>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="px-3 py-2 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-xl bg-white hover:bg-stone-50 text-stone-700 disabled:opacity-50"
        >
          {isRefreshing ? 'Refreshing…' : 'Refresh from Meta'}
        </button>
      </div>

      {isLoading && (
        <div className="grid sm:grid-cols-2 gap-2.5">
          {[0, 1].map(i => (
            <div key={i} className="h-24 bg-stone-100 rounded-xl animate-pulse" />
          ))}
        </div>
      )}

      {!isLoading && sorted.length === 0 && (
        <p className="text-xs text-stone-500 font-sans py-2">
          No message layouts found. Press &ldquo;Refresh from Meta&rdquo; to check again.
        </p>
      )}

      {!isLoading && sorted.length > 0 && (
        <div className="grid sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="Choose a message layout">
          {sorted.map(t => {
            const selectable = t.supported && t.status.toUpperCase() === 'APPROVED';
            const isSelected = t.name === selectedName;
            const reason = !t.supported ? t.unsupportedReason || 'Not supported yet.' : 'Waiting for Meta approval.';
            return (
              <button
                key={t.name}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={disabled || !selectable}
                onClick={() => onSelect(t)}
                title={!selectable ? reason : undefined}
                className={`text-left p-3.5 rounded-xl border transition-colors min-h-[44px] ${
                  isSelected
                    ? 'border-2 border-[#561C08] bg-[#561C08]/5'
                    : selectable
                      ? 'border-stone-200 bg-white hover:border-stone-400 hover:bg-stone-50'
                      : 'border-stone-200 bg-stone-50 opacity-60 cursor-not-allowed'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <span className="text-xs font-sans font-semibold text-stone-900 truncate">
                    {friendlyTitle(t.name)}
                  </span>
                  <span
                    className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold border ${approvalBadgeClass(t.status)}`}
                  >
                    {approvalLabel(t.status)}
                  </span>
                </div>
                <p className="text-[11px] text-stone-500 mb-1 truncate">{describeTemplate(t)}</p>
                <p className="text-[11px] text-stone-600 line-clamp-1">{t.body.text}</p>
                {!selectable && (
                  <p className="text-[10px] text-rose-600 mt-1">{reason}</p>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
