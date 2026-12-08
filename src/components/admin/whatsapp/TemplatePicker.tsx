import React from 'react';
import { RefreshCw, Loader2, Image as ImageIcon, Type as TypeIcon, MessageSquare } from 'lucide-react';
import { StatusBadge } from '../../common/StatusBadge';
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

/** "cart_abandoned_v2" -> "Cart Abandoned V2" — a readable fallback when a template has no friendlier name on file. */
const friendlyTitle = (name: string): string =>
  name
    .split(/[_-]+/)
    .filter(Boolean)
    .map(word => (word.length <= 2 ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');

const headerIcon = (format?: string) => {
  if (format === 'IMAGE') return <ImageIcon size={14} />;
  if (format === 'TEXT') return <TypeIcon size={14} />;
  return <MessageSquare size={14} />;
};

/** Template picker as selectable cards: friendly title, one-line body preview, status badge, approved-first. */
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
    const rank = (t: WhatsAppTemplate) => (t.status.toUpperCase() === 'APPROVED' ? 0 : t.status.toUpperCase() === 'PENDING' ? 1 : 2);
    return rank(a) - rank(b);
  });

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-[10px] uppercase font-bold text-stone-500">Choose a message layout</p>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          title="Refresh from Meta"
          aria-label="Refresh templates from Meta"
          className="w-9 h-9 flex-shrink-0 flex items-center justify-center rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-600 disabled:opacity-50"
        >
          {isRefreshing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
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
        <p className="text-[11px] text-stone-400 font-sans py-2">No message layouts found. Try "Refresh from Meta".</p>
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
                className={`text-left p-3 rounded-xl border transition-colors ${
                  isSelected
                    ? 'border-[#561C08] bg-[#561C08]/5 ring-1 ring-[#561C08]'
                    : selectable
                      ? 'border-stone-200 bg-white hover:border-stone-300 hover:bg-stone-50'
                      : 'border-stone-150 bg-stone-50 opacity-60 cursor-not-allowed'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <span className="flex items-center gap-1.5 text-xs font-sans font-semibold text-stone-800 truncate">
                    {headerIcon(t.header?.format)}
                    {friendlyTitle(t.name)}
                  </span>
                  <StatusBadge status={approvalLabel(t.status)} size="sm" />
                </div>
                <p className="text-[11px] text-stone-500 line-clamp-2">{t.body.text}</p>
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
