import React from 'react';
import { RefreshCw, Loader2 } from 'lucide-react';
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

/** Template dropdown with an approval-status badge per option, plus a "Refresh from Meta" button. */
export const TemplatePicker: React.FC<TemplatePickerProps> = ({
  templates,
  selectedName,
  onSelect,
  onRefresh,
  isLoading,
  isRefreshing,
  disabled,
}) => {
  const selected = templates.find(t => t.name === selectedName) || null;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <select
          value={selectedName}
          disabled={disabled || isLoading}
          onChange={e => {
            const next = templates.find(t => t.name === e.target.value);
            if (next) onSelect(next);
          }}
          className="flex-1 min-w-0 p-2.5 bg-stone-50 border border-stone-200 rounded-xl font-sans text-sm focus:outline-none focus:border-stone-800 disabled:opacity-60"
        >
          <option value="">Select a template…</option>
          {templates.map(t => {
            const selectable = t.supported && t.status.toUpperCase() === 'APPROVED';
            return (
              <option key={t.name} value={t.name} disabled={!selectable}>
                {t.name} — {approvalLabel(t.status)}{!t.supported ? ' (unsupported)' : ''}
              </option>
            );
          })}
        </select>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          title="Refresh from Meta"
          aria-label="Refresh templates from Meta"
          className="w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-600 disabled:opacity-50"
        >
          {isRefreshing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
        </button>
      </div>

      {selected && (
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={approvalLabel(selected.status)} size="sm" />
          {!selected.supported && selected.unsupportedReason && (
            <span className="text-[11px] text-rose-600 font-sans">{selected.unsupportedReason}</span>
          )}
          {selected.status.toUpperCase() !== 'APPROVED' && (
            <span className="text-[11px] text-amber-700 font-sans">
              Draft saving is allowed, but Test and Send are disabled — waiting for Meta approval.
            </span>
          )}
        </div>
      )}

      {isLoading && (
        <p className="text-[11px] text-stone-400 font-sans">Loading templates…</p>
      )}
      {!isLoading && templates.length === 0 && (
        <p className="text-[11px] text-stone-400 font-sans">No templates found. Try "Refresh from Meta".</p>
      )}
    </div>
  );
};
