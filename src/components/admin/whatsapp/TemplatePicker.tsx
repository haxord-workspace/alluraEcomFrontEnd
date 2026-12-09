import React from 'react';
import type { WhatsAppTemplate } from '../../../types/whatsappCampaign';

export interface DraftLayoutButton {
  id: string;
  type: 'VISIT_WEBSITE' | 'COPY_CODE' | 'QUICK_REPLY';
  text: string;
  url?: string;
}

export interface DraftLayout {
  id: string;
  name: string;
  language: string;
  headerType: 'NONE' | 'TEXT' | 'IMAGE';
  headerText: string;
  bodyText: string;
  footerText: string;
  buttons: DraftLayoutButton[];
  createdAt: string;
  updatedAt: string;
}

interface TemplatePickerProps {
  templates: WhatsAppTemplate[];
  selectedName: string;
  onSelect: (template: WhatsAppTemplate) => void;
  onRefresh: () => void;
  isLoading?: boolean;
  isRefreshing?: boolean;
  disabled?: boolean;
  onOpenNewLayout: () => void;
  draftLayouts: DraftLayout[];
  onOpenDraftLayout: (draft: DraftLayout) => void;
  onDuplicateDraftLayout: (draft: DraftLayout) => void;
  onDeleteDraftLayout: (draft: DraftLayout) => void;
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

const normalizeLayoutKey = (name: string): string =>
  name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

const describeTemplate = (t: WhatsAppTemplate): string => {
  const parts: string[] = [];
  if (t.header?.format === 'IMAGE') parts.push('Image header');
  else if (t.header?.format === 'TEXT') parts.push('Text header');
  else parts.push('Text only');
  if (t.buttons?.length) parts.push(`${t.buttons.length} button${t.buttons.length > 1 ? 's' : ''}`);
  if (t.language) parts.push(t.language);
  return parts.join(' • ');
};

/** Text-only message layout cards + draft layouts list. */
export const TemplatePicker: React.FC<TemplatePickerProps> = ({
  templates,
  selectedName,
  onSelect,
  onRefresh,
  isLoading,
  isRefreshing,
  disabled,
  onOpenNewLayout,
  draftLayouts,
  onOpenDraftLayout,
  onDuplicateDraftLayout,
  onDeleteDraftLayout,
}) => {
  const sorted = [...templates].sort((a, b) => {
    const rank = (t: WhatsAppTemplate) =>
      t.status.toUpperCase() === 'APPROVED' ? 0 : t.status.toUpperCase() === 'PENDING' ? 1 : 2;
    return rank(a) - rank(b);
  });

  const findApprovedMatch = (draftName: string): WhatsAppTemplate | undefined => {
    const draftKey = normalizeLayoutKey(draftName);
    if (!draftKey) return undefined;
    return templates.find(
      t =>
        t.supported &&
        t.status.toUpperCase() === 'APPROVED' &&
        (t.name.toLowerCase() === draftName.trim().toLowerCase() || normalizeLayoutKey(t.name) === draftKey)
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] uppercase font-bold text-stone-500">Choose a message layout</p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenNewLayout}
            className="px-3 py-2 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-xl bg-white hover:bg-stone-50 text-stone-700"
          >
            Write a new layout
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="px-3 py-2 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-xl bg-white hover:bg-stone-50 text-stone-700 disabled:opacity-50"
          >
            {isRefreshing ? 'Refreshing…' : 'Refresh from Meta'}
          </button>
        </div>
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

      {draftLayouts.length > 0 && (
        <div className="pt-2 border-t border-stone-100 space-y-2.5">
          <p className="text-[10px] uppercase font-bold text-stone-500">My draft layouts</p>
          <div className="space-y-2">
            {draftLayouts.map(draft => {
              const approvedMatch = findApprovedMatch(draft.name);
              return (
                <div
                  key={draft.id}
                  className="p-3.5 rounded-xl border border-stone-200 bg-stone-50/70 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-sans font-semibold text-stone-900 truncate">
                        {draft.name || 'Untitled layout'}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {draft.language} • Created {new Date(draft.createdAt).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                    {approvedMatch ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Approved, ready to use
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                        Not approved
                      </span>
                    )}
                  </div>

                  {approvedMatch ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] text-emerald-800">
                        This layout is now approved on Meta and ready to send.
                      </p>
                      <button
                        type="button"
                        onClick={() => onSelect(approvedMatch)}
                        className="px-3 py-1.5 min-h-[36px] text-xs font-sans font-semibold bg-[#561C08] text-white rounded-lg hover:bg-[#561C08]/90"
                      >
                        Use approved layout
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-stone-500">
                      Waiting for Meta approval. Submit it to your WhatsApp template approver, then press Refresh from Meta.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenDraftLayout(draft)}
                      className="px-3 py-1.5 min-h-[36px] text-xs font-sans font-semibold border border-stone-200 bg-white rounded-lg text-stone-700 hover:bg-stone-50"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateDraftLayout(draft)}
                      className="px-3 py-1.5 min-h-[36px] text-xs font-sans font-semibold border border-stone-200 bg-white rounded-lg text-stone-700 hover:bg-stone-50"
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteDraftLayout(draft)}
                      className="px-3 py-1.5 min-h-[36px] text-xs font-sans font-semibold border border-stone-200 bg-white rounded-lg text-rose-600 hover:bg-rose-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
