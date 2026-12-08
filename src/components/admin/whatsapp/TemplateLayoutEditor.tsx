import React, { useMemo, useRef, useState } from 'react';
import { X as XIcon } from 'lucide-react';
import { WhatsAppPreview } from './WhatsAppPreview';
import type { WhatsAppTemplate } from '../../../types/whatsappCampaign';
import type { DraftLayout, DraftLayoutButton } from './TemplatePicker';

export interface CustomVersionDraft {
  id: string;
  draftName: string;
  templateName: string;
  headerText: string;
  bodyText: string;
  footerText: string;
  updatedAt: string;
}

type BodyToken =
  | { id: string; kind: 'word'; text: string }
  | { id: string; kind: 'var'; num: number };

const LANGUAGES = ['English', 'Hindi', 'English + Hindi'];
const BUTTON_LABELS: Record<DraftLayoutButton['type'], string> = {
  VISIT_WEBSITE: 'Visit website',
  COPY_CODE: 'Copy coupon code',
  QUICK_REPLY: 'Quick reply',
};

const toSnakeCase = (raw: string): string =>
  raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'custom_whatsapp_layout';

let uidSeq = 1;
const nextUid = () => `tok_${uidSeq++}`;

/** Splits template body into lines of word tokens and locked {{n}} variable tokens. */
const tokenizeBody = (body: string): BodyToken[][] =>
  (body || '').split('\n').map(line => {
    const tokens: BodyToken[] = [];
    const parts = line.split(/(\{\{\d+\}\}|\s+)/g);
    for (const part of parts) {
      if (!part || /^\s+$/.test(part)) continue;
      const m = part.match(/^\{\{(\d+)\}\}$/);
      if (m) {
        tokens.push({ id: nextUid(), kind: 'var', num: Number(m[1]) });
      } else {
        tokens.push({ id: nextUid(), kind: 'word', text: part });
      }
    }
    return tokens;
  });

const serializeTokens = (lines: BodyToken[][]): string =>
  lines
    .map(line =>
      line
        .map(tok => (tok.kind === 'var' ? `{{${tok.num}}}` : tok.text))
        .filter(Boolean)
        .join(' ')
    )
    .join('\n');

/** Plain-language, non-blocking Meta template hints. */
const collectLayoutHints = (params: {
  headerType: 'NONE' | 'TEXT' | 'IMAGE';
  headerText: string;
  bodyText: string;
  footerText: string;
  buttons?: DraftLayoutButton[];
}): string[] => {
  const hints: string[] = [];
  const { headerType, headerText, bodyText, footerText, buttons = [] } = params;
  const trimmedBody = bodyText.trim();

  if (headerType === 'TEXT' && headerText.length > 60) {
    hints.push('Top text is usually limited to 60 characters.');
  }
  if (bodyText.length > 1024) {
    hints.push('Message text should be 1024 characters or fewer.');
  }
  if (footerText.length > 60) {
    hints.push('Footer text is usually limited to 60 characters.');
  }
  if (/^\s|\s$/.test(bodyText)) {
    hints.push('Remove extra spaces at the very start or end of the message.');
  }
  if (/\n{5,}/.test(bodyText)) {
    hints.push('Avoid more than 4 blank lines in a row.');
  }
  if (/^\{\{\d+\}\}/.test(trimmedBody) || /\{\{\d+\}\}$/.test(trimmedBody)) {
    hints.push('Blanks ({{1}}, {{2}}) cannot be at the very start or very end of the message.');
  }
  if (/\{\{\d+\}\}\s*\{\{\d+\}\}/.test(bodyText)) {
    hints.push('Put at least one word between two blanks so they are not back to back.');
  }
  const blankNums = (bodyText.match(/\{\{(\d+)\}\}/g) || []).map(t => Number(t.replace(/\D/g, '')));
  const expected = Array.from({ length: blankNums.length }, (_, i) => i + 1);
  if (blankNums.length > 0 && JSON.stringify([...blankNums].sort((a, b) => a - b)) !== JSON.stringify(expected)) {
    hints.push('Blanks should be numbered in order with no gaps: {{1}}, {{2}}, {{3}}…');
  }
  buttons.forEach(b => {
    if (b.type === 'QUICK_REPLY' && b.text.length > 25) {
      hints.push('Quick reply button text is usually limited to 25 characters.');
    }
  });
  if (buttons.length > 3) {
    hints.push('WhatsApp messages allow at most 3 buttons.');
  }
  return hints;
};

interface TemplateLayoutEditorProps {
  open: boolean;
  mode: 'custom-version' | 'new-layout';
  onClose: () => void;
  /** Required when mode === 'custom-version' */
  template?: WhatsAppTemplate | null;
  /** Sample variable values the admin typed, used in preview and approval request */
  sampleBodyValues?: string[];
  sampleHeaderText?: string;
  sampleHeaderMediaUrl?: string;
  /** Existing custom version draft for this template, if any */
  initialCustomDraft?: CustomVersionDraft | null;
  onSaveCustomDraft?: (draft: CustomVersionDraft) => void;
  onResetCustomDraft?: () => void;
  /** Existing new layout draft when editing/opening from "My draft layouts" */
  initialNewLayout?: DraftLayout | null;
  onSaveNewLayout?: (draft: DraftLayout) => void;
}

export const TemplateLayoutEditor: React.FC<TemplateLayoutEditorProps> = ({
  open,
  mode,
  onClose,
  template,
  sampleBodyValues = [],
  sampleHeaderText,
  sampleHeaderMediaUrl,
  initialCustomDraft,
  onSaveCustomDraft,
  onResetCustomDraft,
  initialNewLayout,
  onSaveNewLayout,
}) => {
  // Custom-version state
  const [draftName, setDraftName] = useState(
    () => initialCustomDraft?.draftName || (template ? `${template.name}_custom` : '')
  );
  const [customHeaderText, setCustomHeaderText] = useState(
    () => initialCustomDraft?.headerText ?? template?.header?.text ?? ''
  );
  const [customFooterText, setCustomFooterText] = useState(
    () => initialCustomDraft?.footerText ?? template?.footer ?? ''
  );
  const [tokenLines, setTokenLines] = useState<BodyToken[][]>(() =>
    tokenizeBody(initialCustomDraft?.bodyText ?? template?.body.text ?? '')
  );

  // New-layout state
  const [layoutName, setLayoutName] = useState(() => initialNewLayout?.name || '');
  const [language, setLanguage] = useState(() => initialNewLayout?.language || LANGUAGES[0]);
  const [newHeaderType, setNewHeaderType] = useState<'NONE' | 'TEXT' | 'IMAGE'>(
    () => initialNewLayout?.headerType || 'NONE'
  );
  const [newHeaderText, setNewHeaderText] = useState(() => initialNewLayout?.headerText || '');
  const [newBodyText, setNewBodyText] = useState(() => initialNewLayout?.bodyText || '');
  const [newFooterText, setNewFooterText] = useState(() => initialNewLayout?.footerText || '');
  const [newButtons, setNewButtons] = useState<DraftLayoutButton[]>(() => initialNewLayout?.buttons || []);
  const newBodyRef = useRef<HTMLTextAreaElement | null>(null);

  const [saveError, setSaveError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);

  const customBodyText = useMemo(() => serializeTokens(tokenLines), [tokenLines]);

  // Diff hint: words in customBodyText that are new/changed vs approved template
  const changedWords = useMemo(() => {
    if (mode !== 'custom-version' || !template) return [];
    const origWords = new Set(
      template.body.text
        .split(/\s+/)
        .map(w => w.trim())
        .filter(Boolean)
    );
    return customBodyText
      .split(/\s+/)
      .map(w => w.trim())
      .filter(w => w && !origWords.has(w));
  }, [mode, template, customBodyText]);

  if (!open) return null;

  const isCustomMode = mode === 'custom-version' && !!template;

  // Token manipulation helpers for custom-version mode
  const updateWord = (lineIdx: number, tokIdx: number, text: string) => {
    setTokenLines(prev =>
      prev.map((line, li) =>
        li === lineIdx ? line.map((tok, ti) => (ti === tokIdx && tok.kind === 'word' ? { ...tok, text } : tok)) : line
      )
    );
  };

  const deleteToken = (lineIdx: number, tokIdx: number) => {
    setTokenLines(prev =>
      prev.map((line, li) => (li === lineIdx ? line.filter((_, ti) => ti !== tokIdx) : line))
    );
  };

  const addWordToLine = (lineIdx: number) => {
    setTokenLines(prev =>
      prev.map((line, li) =>
        li === lineIdx ? [...line, { id: nextUid(), kind: 'word', text: 'word' }] : line
      )
    );
  };

  const addLine = () => {
    setTokenLines(prev => [...prev, [{ id: nextUid(), kind: 'word', text: '' }]]);
  };

  const removeLine = (lineIdx: number) => {
    setTokenLines(prev => {
      if (prev.length <= 1) return prev;
      // Only allow removing a line if it has no locked {{n}} variable
      if (prev[lineIdx].some(t => t.kind === 'var')) return prev;
      return prev.filter((_, li) => li !== lineIdx);
    });
  };

  const moveTokenHorizontal = (lineIdx: number, tokIdx: number, dir: -1 | 1) => {
    setTokenLines(prev => {
      const line = [...prev[lineIdx]];
      const target = tokIdx + dir;
      if (target < 0 || target >= line.length) return prev;
      [line[tokIdx], line[target]] = [line[target], line[tokIdx]];
      return prev.map((l, li) => (li === lineIdx ? line : l));
    });
  };

  const moveTokenVertical = (lineIdx: number, tokIdx: number, dir: -1 | 1) => {
    setTokenLines(prev => {
      const targetLine = lineIdx + dir;
      if (targetLine < 0 || targetLine >= prev.length) return prev;
      const tok = prev[lineIdx][tokIdx];
      return prev.map((line, li) => {
        if (li === lineIdx) return line.filter((_, ti) => ti !== tokIdx);
        if (li === targetLine) return [...line, tok];
        return line;
      });
    });
  };

  const handleResetToApproved = () => {
    if (!template) return;
    setCustomHeaderText(template.header?.text ?? '');
    setCustomFooterText(template.footer ?? '');
    setTokenLines(tokenizeBody(template.body.text));
    onResetCustomDraft?.();
    setSaveError(null);
  };

  // New-layout blank & button helpers
  const nextBlankNumber = (newBodyText.match(/\{\{(\d+)\}\}/g) || []).length + 1;

  const insertBlank = () => {
    const token = `{{${nextBlankNumber}}}`;
    const el = newBodyRef.current;
    if (el && document.activeElement === el) {
      const start = el.selectionStart ?? newBodyText.length;
      const end = el.selectionEnd ?? newBodyText.length;
      setNewBodyText(newBodyText.slice(0, start) + token + newBodyText.slice(end));
    } else {
      setNewBodyText(newBodyText + token);
    }
  };

  const addButton = (type: DraftLayoutButton['type']) => {
    if (newButtons.length >= 3) return;
    setNewButtons([...newButtons, { id: `${Date.now()}`, type, text: '', url: type === 'VISIT_WEBSITE' ? '' : undefined }]);
  };

  const updateButton = (id: string, patch: Partial<DraftLayoutButton>) => {
    setNewButtons(newButtons.map(b => (b.id === id ? { ...b, ...patch } : b)));
  };

  const removeButton = (id: string) => {
    setNewButtons(newButtons.filter(b => b.id !== id));
  };

  const hints = isCustomMode
    ? collectLayoutHints({
        headerType: template!.header?.format === 'IMAGE' ? 'IMAGE' : template!.header?.format === 'TEXT' ? 'TEXT' : 'NONE',
        headerText: customHeaderText,
        bodyText: customBodyText,
        footerText: customFooterText,
      })
    : collectLayoutHints({
        headerType: newHeaderType,
        headerText: newHeaderText,
        bodyText: newBodyText,
        footerText: newFooterText,
        buttons: newButtons,
      });

  const handleSave = () => {
    setSaveError(null);
    if (isCustomMode) {
      if (!draftName.trim()) {
        setSaveError('Please enter a draft name before saving.');
        return;
      }
      onSaveCustomDraft?.({
        id: initialCustomDraft?.id || `cv_${Date.now()}`,
        draftName: draftName.trim(),
        templateName: template!.name,
        headerText: customHeaderText,
        bodyText: customBodyText,
        footerText: customFooterText,
        updatedAt: new Date().toISOString(),
      });
    } else {
      if (!layoutName.trim()) {
        setSaveError('Please enter a layout name before saving.');
        return;
      }
      onSaveNewLayout?.({
        id: initialNewLayout?.id || `dl_${Date.now()}`,
        name: layoutName.trim(),
        language,
        headerType: newHeaderType,
        headerText: newHeaderText,
        bodyText: newBodyText,
        footerText: newFooterText,
        buttons: newButtons,
        createdAt: initialNewLayout?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2000);
  };

  const handleCopyApprovalRequest = async () => {
    const rawName = isCustomMode ? draftName || `${template!.name}_v2` : layoutName || 'new_layout';
    const suggestedName = toSnakeCase(rawName);
    const reqLanguage = isCustomMode ? template!.language || 'en' : language;
    const reqHeaderType = isCustomMode ? template!.header?.format || 'NONE' : newHeaderType;
    const reqHeaderText = isCustomMode ? customHeaderText : newHeaderText;
    const reqBody = isCustomMode ? customBodyText : newBodyText;
    const reqFooter = isCustomMode ? customFooterText : newFooterText;
    const reqButtons = isCustomMode
      ? (template!.buttons || []).map((b, i) => `  ${i + 1}. ${b.type}${b.text ? ` — "${b.text}"` : ''}`)
      : newButtons.map(
          (b, i) => `  ${i + 1}. ${BUTTON_LABELS[b.type]}${b.text ? ` — "${b.text}"` : ''}${b.url ? ` (${b.url})` : ''}`
        );

    const varNums = Array.from(
      new Set((reqBody.match(/\{\{(\d+)\}\}/g) || []).map(t => Number(t.replace(/\D/g, ''))))
    ).sort((a, b) => a - b);

    const sampleLines = varNums.map(num => {
      const val = num === 1 ? 'Priya (customer first name)' : sampleBodyValues[num - 1] || '(sample value)';
      return `  {{${num}}}: ${val}`;
    });

    const block = [
      'Meta WhatsApp Template Approval Request',
      '======================================',
      `Suggested layout name (snake_case): ${suggestedName}`,
      `Language: ${reqLanguage}`,
      'Category: MARKETING',
      `Header type: ${reqHeaderType}${reqHeaderType === 'TEXT' && reqHeaderText ? ` — "${reqHeaderText}"` : ''}`,
      'Body:',
      reqBody.trim() || '(empty)',
      `Footer: ${reqFooter.trim() || '(none)'}`,
      reqButtons.length > 0 ? `Buttons:\n${reqButtons.join('\n')}` : 'Buttons: (none)',
      sampleLines.length > 0 ? `Sample values:\n${sampleLines.join('\n')}` : 'Sample values: (none)',
    ].join('\n');

    try {
      await navigator.clipboard.writeText(block);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const previewTemplate: WhatsAppTemplate = isCustomMode
    ? {
        ...template!,
        header: template!.header
          ? {
              ...template!.header,
              text: customHeaderText,
            }
          : undefined,
        body: {
          ...template!.body,
          text: customBodyText,
        },
        footer: customFooterText || undefined,
      }
    : {
        name: layoutName || 'draft_layout',
        language,
        status: 'PENDING',
        supported: false,
        header:
          newHeaderType === 'NONE'
            ? undefined
            : { format: newHeaderType, text: newHeaderType === 'TEXT' ? newHeaderText : undefined, variableCount: 0 },
        body: {
          text: newBodyText || 'Your message will appear here as you type it.',
          variableCount: nextBlankNumber - 1,
        },
        footer: newFooterText || undefined,
        buttons: newButtons.map((b, idx) => ({
          index: idx,
          type: b.type === 'VISIT_WEBSITE' ? 'URL' : b.type,
          text: b.text || BUTTON_LABELS[b.type],
        })),
      };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/40 backdrop-blur-[1px] flex justify-end">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isCustomMode ? 'Customize this message' : 'Write a new layout'}
        className="w-full lg:max-w-2xl h-full bg-white flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif text-lg text-[#561C08]">
                {isCustomMode ? 'Customize this message' : 'Write a new layout'}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                {isCustomMode ? 'Custom version, not approved' : 'Not approved'}
              </span>
            </div>
            <p className="text-[11px] text-amber-900 mt-1">
              Changed words need Meta approval before they can be sent. Until then, this campaign is sent with the approved text.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close editor"
            className="w-11 h-11 flex items-center justify-center rounded-xl border border-stone-200 text-stone-600 hover:bg-stone-50 shrink-0"
          >
            <XIcon size={16} />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {isCustomMode ? (
            <>
              <div>
                <label htmlFor="wa-custom-draft-name" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
                  Draft name *
                </label>
                <input
                  id="wa-custom-draft-name"
                  type="text"
                  value={draftName}
                  onChange={e => setDraftName(e.target.value)}
                  style={{ fontSize: 16 }}
                  className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
                />
              </div>

              {template!.header?.format === 'TEXT' && (
                <div>
                  <label htmlFor="wa-custom-header" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
                    Header text
                  </label>
                  <input
                    id="wa-custom-header"
                    type="text"
                    value={customHeaderText}
                    onChange={e => setCustomHeaderText(e.target.value)}
                    style={{ fontSize: 16 }}
                    className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
                  />
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[10px] uppercase font-bold text-stone-500">
                    Editable words and lines (blanks stay locked)
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={addLine}
                      className="px-2.5 py-1.5 min-h-[36px] text-xs font-sans font-semibold border border-stone-200 rounded-lg text-stone-700 hover:bg-stone-50"
                    >
                      + Add line
                    </button>
                    <button
                      type="button"
                      onClick={handleResetToApproved}
                      className="px-2.5 py-1.5 min-h-[36px] text-xs font-sans font-semibold border border-stone-200 rounded-lg text-stone-700 hover:bg-stone-50"
                    >
                      Reset to approved text
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {tokenLines.map((line, lineIdx) => (
                    <div key={lineIdx} className="p-3 bg-stone-50 border border-stone-200 rounded-xl space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] uppercase font-bold text-stone-400">Line {lineIdx + 1}</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => addWordToLine(lineIdx)}
                            className="text-[11px] font-semibold text-[#561C08] hover:underline min-h-[28px]"
                          >
                            + Add word
                          </button>
                          {tokenLines.length > 1 && !line.some(t => t.kind === 'var') && (
                            <button
                              type="button"
                              onClick={() => removeLine(lineIdx)}
                              className="text-[11px] font-semibold text-rose-600 hover:underline min-h-[28px]"
                            >
                              Remove line
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {line.map((tok, tokIdx) =>
                          tok.kind === 'var' ? (
                            <div
                              key={tok.id}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#561C08]/10 border border-[#561C08]/30 text-xs font-semibold text-[#561C08]"
                            >
                              <span>{tok.num === 1 ? 'Customer name ({{1}})' : `{{${tok.num}}}`}</span>
                              <button
                                type="button"
                                onClick={() => moveTokenHorizontal(lineIdx, tokIdx, -1)}
                                disabled={tokIdx === 0}
                                aria-label="Move left"
                                className="px-1 text-[11px] disabled:opacity-30"
                              >
                                &larr;
                              </button>
                              <button
                                type="button"
                                onClick={() => moveTokenHorizontal(lineIdx, tokIdx, 1)}
                                disabled={tokIdx === line.length - 1}
                                aria-label="Move right"
                                className="px-1 text-[11px] disabled:opacity-30"
                              >
                                &rarr;
                              </button>
                              {lineIdx > 0 && (
                                <button
                                  type="button"
                                  onClick={() => moveTokenVertical(lineIdx, tokIdx, -1)}
                                  aria-label="Move up"
                                  className="px-1 text-[11px]"
                                >
                                  &uarr;
                                </button>
                              )}
                              {lineIdx < tokenLines.length - 1 && (
                                <button
                                  type="button"
                                  onClick={() => moveTokenVertical(lineIdx, tokIdx, 1)}
                                  aria-label="Move down"
                                  className="px-1 text-[11px]"
                                >
                                  &darr;
                                </button>
                              )}
                            </div>
                          ) : (
                            <div key={tok.id} className="inline-flex items-center gap-1 bg-white border border-stone-200 rounded-lg px-1.5 py-1">
                              <input
                                type="text"
                                value={tok.text}
                                onChange={e => updateWord(lineIdx, tokIdx, e.target.value)}
                                style={{ fontSize: 16, width: `${Math.max(4, tok.text.length + 1)}ch` }}
                                className="max-w-[200px] text-xs bg-transparent focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => deleteToken(lineIdx, tokIdx)}
                                aria-label="Delete word"
                                className="text-stone-400 hover:text-rose-600 px-1 text-xs"
                              >
                                &times;
                              </button>
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {changedWords.length > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs font-sans text-amber-900">
                  <span className="font-semibold">Changed words:</span>{' '}
                  {changedWords.map((w, i) => (
                    <span key={i} className="inline-block bg-amber-200/70 rounded px-1 mr-1 mb-0.5">
                      {w}
                    </span>
                  ))}
                </div>
              )}

              <div>
                <label htmlFor="wa-custom-footer" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
                  Footer text (optional)
                </label>
                <input
                  id="wa-custom-footer"
                  type="text"
                  value={customFooterText}
                  onChange={e => setCustomFooterText(e.target.value)}
                  style={{ fontSize: 16 }}
                  className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
                />
              </div>
            </>
          ) : (
            <>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="wa-new-layout-name" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
                    Layout name *
                  </label>
                  <input
                    id="wa-new-layout-name"
                    type="text"
                    value={layoutName}
                    onChange={e => setLayoutName(e.target.value)}
                    placeholder="e.g. Festive collection drop"
                    style={{ fontSize: 16 }}
                    className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
                  />
                </div>
                <div>
                  <label htmlFor="wa-new-layout-lang" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
                    Language
                  </label>
                  <select
                    id="wa-new-layout-lang"
                    value={language}
                    onChange={e => setLanguage(e.target.value)}
                    style={{ fontSize: 16 }}
                    className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
                  >
                    {LANGUAGES.map(l => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <p className="text-[10px] uppercase font-bold text-stone-500 mb-1">Top part</p>
                <div className="flex gap-2 mb-2 flex-wrap">
                  {(['NONE', 'TEXT', 'IMAGE'] as const).map(t => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setNewHeaderType(t)}
                      className={`px-3 py-2 min-h-[44px] text-xs font-sans font-semibold rounded-xl border ${
                        newHeaderType === t
                          ? 'bg-[#561C08] text-white border-[#561C08]'
                          : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                      }`}
                    >
                      {t === 'NONE' ? 'None' : t === 'TEXT' ? 'Text' : 'Image'}
                    </button>
                  ))}
                </div>
                {newHeaderType === 'TEXT' && (
                  <input
                    type="text"
                    value={newHeaderText}
                    onChange={e => setNewHeaderText(e.target.value)}
                    placeholder="A short bold line at the top of the message"
                    style={{ fontSize: 16 }}
                    className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
                  />
                )}
                {newHeaderType === 'IMAGE' && (
                  <p className="text-xs text-stone-500">An image banner will be requested at the top of this layout.</p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="wa-new-layout-body" className="block text-[10px] uppercase font-bold text-stone-500">
                    Message text
                  </label>
                  <button
                    type="button"
                    onClick={insertBlank}
                    className="px-2.5 py-1 min-h-[36px] text-xs font-sans font-semibold text-[#561C08] hover:underline"
                  >
                    + Add blank ({`{{${nextBlankNumber}}}`})
                  </button>
                </div>
                <textarea
                  id="wa-new-layout-body"
                  ref={newBodyRef}
                  value={newBodyText}
                  onChange={e => setNewBodyText(e.target.value)}
                  placeholder="e.g. Hi {{1}}, our new festive edits are live. Use {{2}} before {{3}}."
                  rows={4}
                  style={{ fontSize: 16 }}
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
                />
                <p className="text-[11px] text-allura-muted mt-1">{newBodyText.length}/1024 characters</p>
              </div>

              <div>
                <label htmlFor="wa-new-layout-footer" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
                  Footer (optional)
                </label>
                <input
                  id="wa-new-layout-footer"
                  type="text"
                  value={newFooterText}
                  onChange={e => setNewFooterText(e.target.value)}
                  placeholder="A small line under the message"
                  style={{ fontSize: 16 }}
                  className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <p className="text-[10px] uppercase font-bold text-stone-500">Buttons (optional, up to 3)</p>
                  {newButtons.length < 3 && (
                    <div className="flex flex-wrap gap-1.5">
                      {(['VISIT_WEBSITE', 'COPY_CODE', 'QUICK_REPLY'] as DraftLayoutButton['type'][]).map(t => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => addButton(t)}
                          className="px-2.5 py-1.5 min-h-[36px] text-xs font-sans font-semibold border border-stone-200 rounded-lg text-stone-700 bg-white hover:bg-stone-50"
                        >
                          + {BUTTON_LABELS[t]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {newButtons.length > 0 && (
                  <div className="space-y-2">
                    {newButtons.map(b => (
                      <div key={b.id} className="flex flex-wrap items-center gap-2 bg-stone-50 border border-stone-200 rounded-xl p-2">
                        <span className="text-[11px] font-semibold text-stone-600 shrink-0">{BUTTON_LABELS[b.type]}</span>
                        <input
                          type="text"
                          value={b.text}
                          onChange={e => updateButton(b.id, { text: e.target.value })}
                          placeholder="Button label"
                          style={{ fontSize: 16 }}
                          className="flex-1 min-w-[120px] min-h-[40px] px-2 bg-white border border-stone-200 rounded-lg focus:outline-none"
                        />
                        {b.type === 'VISIT_WEBSITE' && (
                          <input
                            type="text"
                            value={b.url || ''}
                            onChange={e => updateButton(b.id, { url: e.target.value })}
                            placeholder="Link ending, e.g. shop/new-arrivals"
                            style={{ fontSize: 16 }}
                            className="flex-1 min-w-[140px] min-h-[40px] px-2 bg-white border border-stone-200 rounded-lg focus:outline-none"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => removeButton(b.id)}
                          aria-label="Remove button"
                          className="w-9 h-9 flex items-center justify-center text-stone-500 hover:text-rose-600"
                        >
                          <XIcon size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {hints.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 space-y-1">
              {hints.map((h, i) => (
                <p key={i} className="text-xs text-amber-900">
                  {h}
                </p>
              ))}
            </div>
          )}

          <div>
            <p className="text-[10px] uppercase font-bold text-stone-500 mb-2">Live preview</p>
            <WhatsAppPreview
              template={previewTemplate}
              headerMediaUrl={isCustomMode ? sampleHeaderMediaUrl : undefined}
              headerText={isCustomMode ? customHeaderText || sampleHeaderText : newHeaderText}
              bodyValues={sampleBodyValues}
              buttonValues={[]}
            />
          </div>

          {saveError && <p className="text-xs text-rose-600 font-sans">{saveError}</p>}
        </div>

        {/* Sticky footer actions */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-stone-200 bg-white flex flex-wrap items-center justify-end gap-2 shrink-0">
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
            {savedFeedback
              ? 'Saved!'
              : isCustomMode
                ? 'Save as my draft'
                : 'Save as draft layout'}
          </button>
        </div>
      </div>
    </div>
  );
};
