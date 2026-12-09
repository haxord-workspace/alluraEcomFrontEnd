import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X as XIcon } from 'lucide-react';
import { WhatsAppPreview } from './WhatsAppPreview';
import type { WhatsAppTemplate } from '../../../types/whatsappCampaign';

export interface CustomVersionDraft {
  id: string;
  draftName: string;
  templateName: string;
  headerText: string;
  bodyText: string;
  footerText: string;
  updatedAt: string;
}

interface EditorSnapshot {
  headerText: string;
  bodyText: string;
  footerText: string;
}

interface ChangeItem {
  id: string;
  part: 'Header' | 'Body' | 'Footer';
  lineIndex: number;
  before: string;
  after: string;
}

const EMOJI_SAFE_FONT = 'inherit, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

const toSnakeCase = (raw: string): string =>
  raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'custom_whatsapp_layout';

const countWordsChanged = (before: string, after: string): number => {
  const a = before.trim().split(/\s+/).filter(Boolean);
  const b = after.trim().split(/\s+/).filter(Boolean);
  const maxLen = Math.max(a.length, b.length);
  let diff = 0;
  for (let i = 0; i < maxLen; i++) {
    if (a[i] !== b[i]) diff++;
  }
  return diff;
};

const collectLayoutHints = (params: {
  headerFormat?: string;
  headerText: string;
  bodyText: string;
  footerText: string;
}): string[] => {
  const hints: string[] = [];
  const { headerFormat, headerText, bodyText, footerText } = params;
  const trimmedBody = bodyText.trim();

  if (headerFormat === 'TEXT' && headerText.length > 60) {
    hints.push('Header text is usually limited to 60 characters.');
  }
  if (bodyText.length > 1024) {
    hints.push('Body text is over the 1024-character limit.');
  }
  if (footerText.length > 60) {
    hints.push('Footer text is usually limited to 60 characters.');
  }
  if (/^\s|\s$/.test(bodyText)) {
    hints.push('Remove extra spaces at the start or end of the message.');
  }
  if (/\n{5,}/.test(bodyText)) {
    hints.push('Avoid more than 4 line breaks in a row.');
  }
  if (/^\{\{\d+\}\}/.test(trimmedBody) || /\{\{\d+\}\}$/.test(trimmedBody)) {
    hints.push('Variables ({{1}}, {{2}}) should not be at the very start or end of the message.');
  }
  if (/\{\{\d+\}\}\s*\{\{\d+\}\}/.test(bodyText)) {
    hints.push('Put at least one word between two variables so they are not back to back.');
  }
  return hints;
};

/**
 * Flowing contentEditable document editor where {{n}} variables are locked atomic chips
 * (contentEditable=false, draggable=true). Preserves single & double line breaks.
 */
const TokenDocumentEditor: React.FC<{
  id: string;
  ariaLabel: string;
  value: string;
  syncVersion: number;
  singleLine?: boolean;
  onChange: (next: string) => void;
}> = ({ id, ariaLabel, value, syncVersion, singleLine = false, onChange }) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastSyncedRef = useRef<number>(-1);

  const renderTokensToDom = (el: HTMLDivElement, text: string) => {
    el.innerHTML = '';
    const lines = text.split('\n');
    lines.forEach((line, lineIdx) => {
      const parts = line.split(/(\{\{\d+\}\})/g);
      parts.forEach(part => {
        if (!part) return;
        const m = part.match(/^\{\{(\d+)\}\}$/);
        if (m) {
          const num = Number(m[1]);
          const chip = document.createElement('span');
          chip.contentEditable = 'false';
          chip.draggable = true;
          chip.dataset.token = part;
          chip.className =
            'inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded bg-[#561C08]/12 border border-[#561C08]/30 text-[#561C08] font-semibold text-xs select-all cursor-grab align-baseline';
          chip.textContent = num === 1 ? 'Customer name' : part;
          el.appendChild(chip);
        } else {
          el.appendChild(document.createTextNode(part));
        }
      });
      if (!singleLine && lineIdx < lines.length - 1) {
        el.appendChild(document.createElement('br'));
      }
    });
  };

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (lastSyncedRef.current !== syncVersion) {
      lastSyncedRef.current = syncVersion;
      renderTokensToDom(el, value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncVersion]);

  const serializeNode = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || '').replace(/\u00A0/g, ' ');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    if (el.dataset.token) return el.dataset.token;
    if (el.tagName === 'BR') return '\n';

    let inner = '';
    el.childNodes.forEach(child => {
      inner += serializeNode(child);
    });
    if (el.tagName === 'DIV' || el.tagName === 'P') {
      // Browsers wrap new lines in <div> or <p> inside contentEditable
      return `\n${inner}`;
    }
    return inner;
  };

  const serializeDom = (): string => {
    const el = editorRef.current;
    if (!el) return '';
    let out = '';
    el.childNodes.forEach((child, idx) => {
      const chunk = serializeNode(child);
      if (idx === 0 && chunk.startsWith('\n') && (child as HTMLElement).tagName === 'DIV') {
        out += chunk.slice(1);
      } else {
        out += chunk;
      }
    });
    return singleLine ? out.replace(/\n/g, ' ') : out;
  };

  const handleInput = () => {
    onChange(serializeDom());
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (singleLine && e.key === 'Enter') {
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const br = document.createElement('br');
      range.insertNode(br);
      range.setStartAfter(br);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      handleInput();
      return;
    }

    // Prevent backspace/delete from accidentally deleting a locked {{n}} chip when the cursor sits next to it
    if (e.key === 'Backspace' || e.key === 'Delete') {
      const sel = window.getSelection();
      if (!sel || !sel.isCollapsed || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      const container = range.startContainer;
      const offset = range.startOffset;
      const adjacent =
        e.key === 'Backspace'
          ? offset === 0
            ? container.previousSibling
            : container.nodeType === Node.ELEMENT_NODE
              ? container.childNodes[offset - 1]
              : null
          : container.nodeType === Node.TEXT_NODE && offset === (container.textContent?.length ?? 0)
            ? container.nextSibling
            : container.nodeType === Node.ELEMENT_NODE
              ? container.childNodes[offset]
              : null;

      if (adjacent instanceof HTMLElement && adjacent.dataset.token) {
        e.preventDefault();
      }
    }
  };

  return (
    <div
      id={id}
      ref={editorRef}
      role="textbox"
      aria-label={ariaLabel}
      aria-multiline={!singleLine}
      contentEditable
      suppressContentEditableWarning
      onInput={handleInput}
      onKeyDown={handleKeyDown}
      style={{ fontSize: 16, fontFamily: EMOJI_SAFE_FONT }}
      className="w-full min-h-[44px] p-3 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800 whitespace-pre-wrap leading-relaxed text-stone-800"
    />
  );
};

interface TemplateLayoutEditorProps {
  open: boolean;
  onClose: () => void;
  template: WhatsAppTemplate;
  sampleBodyValues: string[];
  sampleHeaderText?: string;
  sampleHeaderMediaUrl?: string;
  initialCustomDraft?: CustomVersionDraft | null;
  onSaveCustomDraft: (draft: CustomVersionDraft) => void;
  onResetCustomDraft: () => void;
  approvalPhotoNote?: string;
}

export const TemplateLayoutEditor: React.FC<TemplateLayoutEditorProps> = ({
  open,
  onClose,
  template,
  sampleBodyValues,
  sampleHeaderText,
  sampleHeaderMediaUrl,
  initialCustomDraft,
  onSaveCustomDraft,
  onResetCustomDraft,
  approvalPhotoNote,
}) => {
  const approvedSnapshot: EditorSnapshot = useMemo(
    () => ({
      headerText: template.header?.text ?? '',
      bodyText: template.body.text ?? '',
      footerText: template.footer ?? '',
    }),
    [template]
  );

  const initialSnapshot: EditorSnapshot = useMemo(
    () => ({
      headerText: initialCustomDraft?.headerText ?? approvedSnapshot.headerText,
      bodyText: initialCustomDraft?.bodyText ?? approvedSnapshot.bodyText,
      footerText: initialCustomDraft?.footerText ?? approvedSnapshot.footerText,
    }),
    [initialCustomDraft, approvedSnapshot]
  );

  const [draftName, setDraftName] = useState(
    () => initialCustomDraft?.draftName || `${template.name}_custom`
  );
  const [current, setCurrent] = useState<EditorSnapshot>(initialSnapshot);
  const [history, setHistory] = useState<EditorSnapshot[]>([initialSnapshot]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const [syncVersion, setSyncVersion] = useState(0);

  const [leftTab, setLeftTab] = useState<'edit' | 'changes'>('edit');
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [copied, setCopied] = useState(false);

  const pushSnapshot = (next: EditorSnapshot) => {
    setCurrent(next);
    setHistory(prev => {
      const sliced = prev.slice(0, historyIdx + 1);
      return [...sliced, next].slice(-40);
    });
    setHistoryIdx(prev => Math.min(prev + 1, 39));
  };

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  const handleUndo = () => {
    if (!canUndo) return;
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    setCurrent(history[nextIdx]);
    setSyncVersion(v => v + 1);
  };

  const handleRedo = () => {
    if (!canRedo) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    setCurrent(history[nextIdx]);
    setSyncVersion(v => v + 1);
  };

  const handleResetToApproved = () => {
    pushSnapshot(approvedSnapshot);
    setSyncVersion(v => v + 1);
    onResetCustomDraft();
    setSaveError(null);
  };

  const changesList = useMemo<ChangeItem[]>(() => {
    const items: ChangeItem[] = [];
    if (template.header?.format === 'TEXT' && current.headerText !== approvedSnapshot.headerText) {
      items.push({
        id: 'header',
        part: 'Header',
        lineIndex: 0,
        before: approvedSnapshot.headerText,
        after: current.headerText,
      });
    }
    const beforeLines = approvedSnapshot.bodyText.split('\n');
    const afterLines = current.bodyText.split('\n');
    const maxLines = Math.max(beforeLines.length, afterLines.length);
    for (let i = 0; i < maxLines; i++) {
      const b = beforeLines[i] ?? '';
      const a = afterLines[i] ?? '';
      if (b !== a) {
        items.push({ id: `body-${i}`, part: 'Body', lineIndex: i, before: b, after: a });
      }
    }
    if (current.footerText !== approvedSnapshot.footerText) {
      items.push({
        id: 'footer',
        part: 'Footer',
        lineIndex: 0,
        before: approvedSnapshot.footerText,
        after: current.footerText,
      });
    }
    return items;
  }, [current, approvedSnapshot, template.header?.format]);

  const revertSingleChange = (item: ChangeItem) => {
    if (item.part === 'Header') {
      pushSnapshot({ ...current, headerText: approvedSnapshot.headerText });
    } else if (item.part === 'Footer') {
      pushSnapshot({ ...current, footerText: approvedSnapshot.footerText });
    } else {
      const beforeLines = approvedSnapshot.bodyText.split('\n');
      const afterLines = current.bodyText.split('\n');
      afterLines[item.lineIndex] = beforeLines[item.lineIndex] ?? '';
      pushSnapshot({ ...current, bodyText: afterLines.join('\n') });
    }
    setSyncVersion(v => v + 1);
  };

  const wordsChanged =
    countWordsChanged(approvedSnapshot.headerText, current.headerText) +
    countWordsChanged(approvedSnapshot.bodyText, current.bodyText) +
    countWordsChanged(approvedSnapshot.footerText, current.footerText);

  const variablesCount = (current.bodyText.match(/\{\{\d+\}\}/g) || []).length;
  const hints = collectLayoutHints({
    headerFormat: template.header?.format,
    headerText: current.headerText,
    bodyText: current.bodyText,
    footerText: current.footerText,
  });

  const handleSave = () => {
    setSaveError(null);
    if (!draftName.trim()) {
      setSaveError('Please enter a draft name before saving.');
      return;
    }
    onSaveCustomDraft({
      id: initialCustomDraft?.id || `cv_${template.name}`,
      draftName: draftName.trim(),
      templateName: template.name,
      headerText: current.headerText,
      bodyText: current.bodyText,
      footerText: current.footerText,
      updatedAt: new Date().toISOString(),
    });
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2000);
  };

  const handleCopyApprovalRequest = async () => {
    const suggestedName = toSnakeCase(draftName || `${template.name}_v2`);
    const varNums = Array.from(
      new Set((current.bodyText.match(/\{\{(\d+)\}\}/g) || []).map(t => Number(t.replace(/\D/g, ''))))
    ).sort((a, b) => a - b);

    const sampleLines = varNums.map(num => {
      const val = num === 1 ? 'Customer first name (auto)' : sampleBodyValues[num - 1] || '(sample value)';
      return `  {{${num}}}: ${val}`;
    });

    const buttonsList = (template.buttons || []).map(
      (b, i) => `  ${i + 1}. ${b.type}${b.text ? ` — "${b.text}"` : ''}`
    );

    const headerTypeLabel = approvalPhotoNote
      ? `IMAGE (requested photo: ${approvalPhotoNote})`
      : template.header?.format === 'TEXT'
        ? `TEXT — "${current.headerText}"`
        : template.header?.format || 'NONE';

    const block = [
      'Meta WhatsApp Template Approval Request',
      '======================================',
      `Suggested layout name (snake_case): ${suggestedName}`,
      `Language: ${template.language || 'en'}`,
      'Category: MARKETING',
      `Header type: ${headerTypeLabel}`,
      'Body:',
      current.bodyText.trim() || '(empty)',
      `Footer: ${current.footerText.trim() || '(none)'}`,
      buttonsList.length > 0 ? `Buttons:\n${buttonsList.join('\n')}` : 'Buttons: (none)',
      sampleLines.length > 0 ? `Sample values:\n${sampleLines.join('\n')}` : 'Sample values: (none)',
      ...(approvalPhotoNote ? [`Photo note: ${approvalPhotoNote}`] : []),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(block);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  if (!open) return null;

  const previewTemplate: WhatsAppTemplate = {
    ...template,
    header: template.header
      ? {
          ...template.header,
          text: current.headerText,
        }
      : undefined,
    body: {
      ...template.body,
      text: current.bodyText,
    },
    footer: current.footerText || undefined,
  };

  const previewSection = (
    <div className="space-y-4">
      <WhatsAppPreview
        template={previewTemplate}
        headerMediaUrl={template.header?.format === 'IMAGE' ? sampleHeaderMediaUrl : undefined}
        headerText={current.headerText || sampleHeaderText}
        bodyValues={sampleBodyValues}
        buttonValues={[]}
      />

      {changesList.length > 0 && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1">
          <p className="text-[10px] uppercase font-bold text-amber-900">Changed vs approved</p>
          {changesList.map(c => (
            <p key={c.id} className="text-xs text-amber-950 break-words">
              <span className="font-semibold">{c.part}:</span>{' '}
              <span className="bg-amber-200/70 rounded px-1">{c.after || '(removed)'}</span>
            </p>
          ))}
        </div>
      )}

      {/* Side summary cards */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-stone-50 border border-stone-200 rounded-xl p-2.5 text-center">
          <p className="text-[10px] uppercase font-bold text-stone-400">Words changed</p>
          <p className="text-sm font-bold text-[#561C08] mt-0.5">{wordsChanged}</p>
        </div>
        <div className="bg-stone-50 border border-stone-200 rounded-xl p-2.5 text-center">
          <p className="text-[10px] uppercase font-bold text-stone-400">Body chars</p>
          <p className="text-sm font-bold text-[#561C08] mt-0.5">{current.bodyText.length}/1024</p>
        </div>
        <div className="bg-stone-50 border border-stone-200 rounded-xl p-2.5 text-center">
          <p className="text-[10px] uppercase font-bold text-stone-400">Variables</p>
          <p className="text-sm font-bold text-[#561C08] mt-0.5">{variablesCount}</p>
        </div>
      </div>

      {hints.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 space-y-1">
          {hints.map((h, i) => (
            <p key={i} className="text-xs text-amber-900">
              {h}
            </p>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/45 backdrop-blur-[1px] flex items-center justify-center lg:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit message text"
        className="w-full h-full lg:max-w-6xl lg:h-[90vh] lg:rounded-2xl bg-white flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Top bar */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-stone-200 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
              <input
                id="wa-custom-draft-name"
                type="text"
                value={draftName}
                onChange={e => setDraftName(e.target.value)}
                aria-label="Draft name"
                placeholder="Draft name *"
                style={{ fontSize: 16 }}
                className="min-w-[180px] flex-1 max-w-xs min-h-[44px] px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
              />
              <span className="px-2.5 py-1 rounded-full text-[11px] font-sans font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                Custom version, not approved
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                className="px-3 py-2 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50 disabled:opacity-40"
              >
                Undo
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo}
                className="px-3 py-2 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50 disabled:opacity-40"
              >
                Redo
              </button>
              <button
                type="button"
                onClick={handleResetToApproved}
                className="px-3 py-2 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50"
              >
                Reset to approved text
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close editor"
                className="w-11 h-11 flex items-center justify-center rounded-xl border border-stone-200 text-stone-600 hover:bg-stone-50"
              >
                <XIcon size={16} />
              </button>
            </div>
          </div>

          <p className="text-xs font-sans text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2">
            Changed words need Meta approval before they can be sent. Until approved, this campaign is sent with the approved text.
          </p>
        </div>

        {/* Two-panel dashboard */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid lg:grid-cols-[1fr_360px] gap-6 items-start">
            {/* Left panel: Edit text / Changes */}
            <div className="space-y-4 min-w-0">
              <div className="flex items-center gap-2 border-b border-stone-200 pb-2">
                <button
                  type="button"
                  onClick={() => setLeftTab('edit')}
                  className={`px-3.5 py-2 min-h-[44px] text-xs font-sans font-semibold rounded-xl ${
                    leftTab === 'edit' ? 'bg-[#561C08] text-white' : 'text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  Edit text
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab('changes')}
                  className={`px-3.5 py-2 min-h-[44px] text-xs font-sans font-semibold rounded-xl ${
                    leftTab === 'changes' ? 'bg-[#561C08] text-white' : 'text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  Changes ({changesList.length})
                </button>
              </div>

              {leftTab === 'edit' ? (
                <div className="space-y-4">
                  <p className="text-xs text-allura-muted">
                    Type anywhere in the text below. Highlighted chips like Customer name and {'{{2}}'} stay locked so they cannot be broken — drag or cut &amp; paste to move them.
                  </p>

                  {template.header?.format === 'TEXT' && (
                    <div>
                      <label htmlFor="wa-doc-header" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
                        Header text
                      </label>
                      <TokenDocumentEditor
                        id="wa-doc-header"
                        ariaLabel="Header text"
                        value={current.headerText}
                        syncVersion={syncVersion}
                        singleLine
                        onChange={val => pushSnapshot({ ...current, headerText: val })}
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="wa-doc-body" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
                      Body
                    </label>
                    <TokenDocumentEditor
                      id="wa-doc-body"
                      ariaLabel="Body text"
                      value={current.bodyText}
                      syncVersion={syncVersion}
                      onChange={val => pushSnapshot({ ...current, bodyText: val })}
                    />
                  </div>

                  <div>
                    <label htmlFor="wa-doc-footer" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
                      Footer (optional)
                    </label>
                    <TokenDocumentEditor
                      id="wa-doc-footer"
                      ariaLabel="Footer text"
                      value={current.footerText}
                      syncVersion={syncVersion}
                      singleLine
                      onChange={val => pushSnapshot({ ...current, footerText: val })}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {changesList.length === 0 ? (
                    <p className="text-xs text-stone-500 py-4">
                      No changes yet. Your draft matches the approved Meta template.
                    </p>
                  ) : (
                    changesList.map(item => (
                      <div key={item.id} className="p-3.5 bg-stone-50 border border-stone-200 rounded-xl space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] uppercase font-bold text-stone-500">
                            {item.part} {item.part === 'Body' ? `(Line ${item.lineIndex + 1})` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => revertSingleChange(item)}
                            className="px-2.5 py-1 min-h-[32px] text-xs font-sans font-semibold border border-stone-200 bg-white rounded-lg text-stone-700 hover:bg-stone-100"
                          >
                            Revert
                          </button>
                        </div>
                        <div className="text-xs space-y-1">
                          <p className="text-rose-700 line-through break-words">{item.before || '(empty)'}</p>
                          <p className="text-emerald-800 font-medium break-words">{item.after || '(empty)'}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Mobile collapsible preview */}
              <div className="lg:hidden pt-2">
                <button
                  type="button"
                  onClick={() => setMobilePreviewOpen(o => !o)}
                  className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-sans font-semibold text-stone-700"
                >
                  <span>Preview</span>
                  <span>{mobilePreviewOpen ? 'Hide' : 'Show'}</span>
                </button>
                {mobilePreviewOpen && <div className="mt-3">{previewSection}</div>}
              </div>
            </div>

            {/* Desktop right panel: Live preview + summary cards */}
            <div className="hidden lg:block sticky top-0 space-y-3">
              <p className="text-[10px] uppercase font-bold text-stone-500">Live preview</p>
              {previewSection}
            </div>
          </div>
        </div>

        {/* Sticky bottom bar */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-stone-200 bg-white flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="min-w-0">
            {saveError && <p className="text-xs text-rose-600 font-sans">{saveError}</p>}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleCopyApprovalRequest}
              className="px-4 py-2.5 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50"
            >
              {copied ? 'Copied!' : 'Copy approval request'}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2.5 min-h-[44px] text-xs font-sans font-semibold bg-[#561C08] text-white rounded-xl hover:bg-[#561C08]/90"
            >
              {savedFeedback ? 'Saved!' : 'Save as my draft'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
