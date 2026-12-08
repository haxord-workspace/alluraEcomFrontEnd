import React, { useRef, useState } from 'react';
import { Upload, Loader2, Bookmark, Trash2 } from 'lucide-react';
import { uploadWhatsAppCampaignImage, whatsappCampaignErrorMessage } from '../../../service/whatsappCampaigns';
import { useAdmin } from '../../../context/AdminContext';
import { readLocal, writeLocal, removeLocal } from '../../../utils/whatsappLocalStore';
import type { Coupon } from '../../../types';
import type { WhatsAppTemplate, WhatsAppButtonValue } from '../../../types/whatsappCampaign';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const NAME_TOKEN = '{name}';
const QUICK_EMOJIS = ['✨', '🎉', '🛍️', '💝', '🔥', '⏰', '👗', '🎁', '💃', '🌸', '🪔', '❤️'];
const GREETING_CHIPS = ['Dear ', 'Hi ', 'Hello '];
const GREETING_WORD_PATTERN = /\b(hi|hello|hey|dear|namaste)\b/i;

/** True when the template's own body text already greets right before {{1}} (e.g. "Hi {{1}}"). */
const templateGreetsBeforeName = (bodyText: string): boolean => {
  const idx = bodyText.indexOf('{{1}}');
  if (idx === -1) return false;
  const lineStart = bodyText.lastIndexOf('\n', idx) + 1;
  return GREETING_WORD_PATTERN.test(bodyText.slice(lineStart, idx));
};
/** Keeps emoji glyphs crisp on Windows Chrome instead of rendering as a broken box. */
const EMOJI_SAFE_FONT = 'inherit, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

interface SnippetEntry {
  name: string;
  text: string;
}

interface TemplateFieldsProps {
  template: WhatsAppTemplate;
  /** Changes whenever a different campaign/template is loaded, so internal "derive from saved value" state resets cleanly. */
  resetKey: string;
  headerMediaUrl?: string;
  onHeaderMediaUrlChange: (url: string | undefined) => void;
  headerText?: string;
  onHeaderTextChange: (text: string) => void;
  bodyValues: string[];
  onBodyValuesChange: (values: string[]) => void;
  buttonValues: WhatsAppButtonValue[];
  onButtonValuesChange: (values: WhatsAppButtonValue[]) => void;
  couponCode?: string;
  onCouponCodeChange: (code: string | undefined) => void;
  coupons: Coupon[];
  fieldErrors: Record<string, string>;
  /** Storefront origin, for a dynamic URL button whose template didn't send a fixed prefix. */
  storefrontOrigin: string;
}

const fieldError = (errors: Record<string, string>, path: string) => errors[path];

/** Blocks Enter so a single-line value never turns into a line break the backend will reject. */
const blockEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') e.preventDefault();
};

/** Non-blocking Meta single-line rules: no breaks/tabs, no 5+ consecutive spaces, no leading/trailing spaces. */
const lineWarning = (value: string): string | null => {
  if (/[\n\t]/.test(value)) return 'Line breaks and tabs are not allowed.';
  if (/ {5,}/.test(value)) return 'Avoid more than 4 consecutive spaces.';
  if (/^\s|\s$/.test(value)) return 'Leading/trailing spaces will be trimmed on blur.';
  return null;
};

/** Inserts text at the input's current cursor position (or appends, with no selection). */
const insertAtCursor = (input: HTMLInputElement | null, current: string, insert: string): { next: string; caret: number } => {
  const start = input?.selectionStart ?? current.length;
  const end = input?.selectionEnd ?? current.length;
  const next = current.slice(0, start) + insert + current.slice(end);
  return { next, caret: start + insert.length };
};

/** Renders text with {{n}} highlighted: accent when a value is filled, amber when still empty. */
const HighlightedBody: React.FC<{ text: string; bodyValues: string[]; className?: string }> = ({ text, bodyValues, className }) => {
  const parts = text.split(/(\{\{\d+\}\})/g);
  return (
    <p className={className} style={{ fontFamily: EMOJI_SAFE_FONT }}>
      {parts.map((part, i) => {
        const match = part.match(/^\{\{(\d+)\}\}$/);
        if (!match) return <React.Fragment key={i}>{part}</React.Fragment>;
        const idx = Number(match[1]) - 1;
        const filled = !!bodyValues[idx]?.trim();
        return (
          <span
            key={i}
            className={filled ? 'bg-[#561C08]/10 text-[#561C08] font-semibold rounded px-0.5' : 'bg-amber-200/70 text-amber-900 font-semibold rounded px-0.5'}
          >
            {part}
          </span>
        );
      })}
    </p>
  );
};

/** "+ Insert {name}" — inserts the literal token at the field's cursor position. */
const InsertNameButton: React.FC<{ onInsert: () => void }> = ({ onInsert }) => (
  <button
    type="button"
    onClick={onInsert}
    className="text-[10px] font-sans font-semibold text-[#561C08] hover:underline min-h-[28px] px-1"
  >
    + Insert {NAME_TOKEN}
  </button>
);

/**
 * The {{1}} control for templates whose first variable is the customer's name. Two modes:
 * - Name: saved value is greeting + "{name}" + suffix (default "{name}" alone).
 * - Custom text: a plain single-line input.
 * Mode, greeting and suffix are re-derived from the saved value whenever `resetKey` changes
 * (a different campaign/template loaded), not on every keystroke — so typing doesn't fight itself.
 */
const NameVariableControl: React.FC<{
  resetKey: string;
  value: string;
  onChange: (value: string) => void;
  fieldErrorText?: string;
  /** True when the template's body already greets right before {{1}} (e.g. "Hi {{1}}"). */
  templateGreetsAlready: boolean;
}> = ({ resetKey, value, onChange, fieldErrorText, templateGreetsAlready }) => {
  const deriveFromValue = (v: string) => {
    if (v === NAME_TOKEN || !v) return { mode: 'name' as const, greeting: '', suffix: '' };
    if (v.includes(NAME_TOKEN)) {
      const idx = v.indexOf(NAME_TOKEN);
      return { mode: 'name' as const, greeting: v.slice(0, idx), suffix: v.slice(idx + NAME_TOKEN.length) };
    }
    return { mode: 'custom' as const, greeting: '', suffix: '' };
  };

  const [state, setState] = useState(() => deriveFromValue(value));
  const [customText, setCustomText] = useState(() => (deriveFromValue(value).mode === 'custom' ? value : ''));
  const lastResetKey = useRef(resetKey);
  if (lastResetKey.current !== resetKey) {
    lastResetKey.current = resetKey;
    const derived = deriveFromValue(value);
    setState(derived);
    setCustomText(derived.mode === 'custom' ? value : '');
  }

  const emit = (next: typeof state) => {
    setState(next);
    onChange(next.mode === 'name' ? `${next.greeting}${NAME_TOKEN}${next.suffix}` : customText);
  };

  return (
    <div>
      <label className="block text-[10px] uppercase font-bold text-stone-500 mb-1">Customer name ({'{{1}}'}) *</label>
      <div className="flex gap-2 mb-2">
        <button
          type="button"
          onClick={() => emit({ ...state, mode: 'name' })}
          className={`flex-1 min-h-[44px] px-3 py-2 text-xs font-sans font-semibold rounded-lg border ${
            state.mode === 'name' ? 'bg-[#561C08] text-white border-[#561C08]' : 'border-stone-200 text-stone-600'
          }`}
        >
          Customer's first name
        </button>
        <button
          type="button"
          onClick={() => {
            setState(s => ({ ...s, mode: 'custom' }));
            onChange(customText);
          }}
          className={`flex-1 min-h-[44px] px-3 py-2 text-xs font-sans font-semibold rounded-lg border ${
            state.mode === 'custom' ? 'bg-[#561C08] text-white border-[#561C08]' : 'border-stone-200 text-stone-600'
          }`}
        >
          Custom text
        </button>
      </div>

      {state.mode === 'name' ? (
        <div className="space-y-2 bg-stone-50 border border-stone-200 rounded-xl p-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center px-2 py-1 bg-white border border-stone-200 rounded-lg font-mono text-xs text-stone-700">
              {NAME_TOKEN}
            </span>
            <span className="text-[10px] text-allura-muted">Replaced with each customer's first name when sent.</span>
          </div>
          {templateGreetsAlready && !state.greeting ? (
            <p className="text-[10px] text-allura-muted">This template already starts with a greeting, so only the name is added.</p>
          ) : (
            <div>
              <label className="block text-[10px] text-stone-400 mb-1">Greeting before name</label>
              <input
                type="text"
                maxLength={30}
                value={state.greeting}
                onChange={e => emit({ ...state, greeting: e.target.value })}
                onKeyDown={blockEnter}
                style={{ fontSize: 16 }}
                className="w-full min-h-[44px] p-2 bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-stone-800"
              />
              {!templateGreetsAlready && (
                <div className="flex gap-1.5 mt-1 flex-wrap">
                  {GREETING_CHIPS.map(chip => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => emit({ ...state, greeting: chip })}
                      className="px-2 py-1 min-h-[28px] text-[10px] font-sans bg-white border border-stone-200 rounded-full hover:bg-stone-100"
                    >
                      "{chip.trim()}"
                    </button>
                  ))}
                </div>
              )}
              {templateGreetsAlready && state.greeting && (
                <p className="text-[11px] text-amber-700 mt-1">This will read as a double greeting. Remove the greeting.</p>
              )}
            </div>
          )}
          <div>
            <label className="block text-[10px] text-stone-400 mb-1">Text after name</label>
            <input
              type="text"
              maxLength={30}
              value={state.suffix}
              onChange={e => emit({ ...state, suffix: e.target.value })}
              onKeyDown={blockEnter}
              style={{ fontSize: 16 }}
              className="w-full min-h-[44px] p-2 bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-stone-800"
            />
          </div>
          <p className="text-[10px] text-allura-muted">
            Saved as "{state.greeting}{NAME_TOKEN}{state.suffix}". If a customer has no saved name, the message says "there" (for example, "Hi there").
          </p>
        </div>
      ) : (
        <input
          type="text"
          required
          maxLength={1000}
          value={customText}
          onChange={e => {
            setCustomText(e.target.value);
            onChange(e.target.value);
          }}
          onKeyDown={blockEnter}
          style={{ fontSize: 16 }}
          className={`w-full min-h-[44px] p-2.5 bg-stone-50 border rounded-xl focus:outline-none focus:border-stone-800 ${
            fieldErrorText ? 'border-red-400' : 'border-stone-200'
          }`}
        />
      )}
      {fieldErrorText && <p className="text-[11px] text-rose-600 mt-1">{fieldErrorText}</p>}
    </div>
  );
};

export const TemplateFields: React.FC<TemplateFieldsProps> = ({
  template,
  resetKey,
  headerMediaUrl,
  onHeaderMediaUrlChange,
  headerText,
  onHeaderTextChange,
  bodyValues,
  onBodyValuesChange,
  buttonValues,
  onButtonValuesChange,
  couponCode,
  onCouponCodeChange,
  coupons,
  fieldErrors,
  storefrontOrigin,
}) => {
  const { currentAdmin } = useAdmin();
  const adminId = currentAdmin?.id || '';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const bodyInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const headerInputRef = useRef<HTMLInputElement>(null);
  const [snippets, setSnippets] = useState<SnippetEntry[]>(() => readLocal(adminId, 'snippets', []));
  const [snippetMenuFor, setSnippetMenuFor] = useState<number | null>(null);

  const setBodyValue = (index: number, value: string) => {
    const next = [...bodyValues];
    next[index] = value;
    onBodyValuesChange(next);
  };

  const trimOnBlur = (index: number) => {
    const current = bodyValues[index] ?? '';
    const trimmed = current.trim().replace(/ {2,}/g, m => (m.length > 4 ? ' '.repeat(4) : m));
    if (trimmed !== current) setBodyValue(index, trimmed);
  };

  const insertIntoBody = (index: number, text: string) => {
    const input = bodyInputRefs.current[index] || null;
    const { next } = insertAtCursor(input, bodyValues[index] ?? '', text);
    setBodyValue(index, next);
  };

  const insertIntoHeader = (text: string) => {
    const { next } = insertAtCursor(headerInputRef.current, headerText ?? '', text);
    onHeaderTextChange(next);
  };

  const saveSnippet = (index: number) => {
    const text = (bodyValues[index] ?? '').trim();
    if (!text) return;
    const name = window.prompt('Name this snippet:', text.slice(0, 20));
    if (!name) return;
    const next = [...snippets.filter(s => s.name !== name), { name, text }];
    setSnippets(next);
    writeLocal(adminId, 'snippets', next);
  };

  const deleteSnippet = (name: string) => {
    const next = snippets.filter(s => s.name !== name);
    setSnippets(next);
    writeLocal(adminId, 'snippets', next);
    if (next.length === 0) removeLocal(adminId, 'snippets');
  };

  const setButtonValue = (index: number, value: string) => {
    const existing = buttonValues.filter(v => v.index !== index);
    onButtonValuesChange([...existing, { index, value }]);
  };

  /** Strips a leading "/" and surrounding spaces — the saved value is the link ending only. */
  const stripButtonValue = (index: number) => {
    const current = getButtonValue(index);
    const cleaned = current.trim().replace(/^\/+/, '');
    if (cleaned !== current) setButtonValue(index, cleaned);
  };

  const getButtonValue = (index: number) => buttonValues.find(v => v.index === index)?.value ?? '';

  const handleCouponChange = (code: string) => {
    onCouponCodeChange(code || undefined);
    if (template.name === 'coupon_offer' && code) {
      const next = [...bodyValues];
      next[2] = code; // {{3}}
      onBodyValuesChange(next);
    }
  };

  const handleFileSelect = async (file: File) => {
    setUploadError(null);
    if (!/^image\/(jpeg|png)$/.test(file.type)) {
      setUploadError('Meta only accepts JPG or PNG images.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setUploadError('Image must be 5 MB or smaller.');
      return;
    }
    setUploadProgress(0);
    try {
      const result = await uploadWhatsAppCampaignImage(file, setUploadProgress);
      onHeaderMediaUrlChange(result.url);
    } catch (err) {
      setUploadError(whatsappCampaignErrorMessage(err, 'Image upload failed'));
    } finally {
      setUploadProgress(null);
    }
  };

  const headerFormat = template.header?.format;
  const headerVariableCount = template.header?.variableCount ?? 0;
  const activeCoupons = coupons.filter(c => c.status === 'Active');

  return (
    <div className="space-y-5">
      {/* Header */}
      {headerFormat === 'IMAGE' && (
        <div>
          <label className="block text-[10px] uppercase font-bold text-stone-500 mb-1">Header image *</label>
          {headerMediaUrl ? (
            <div className="flex items-center gap-3">
              <img src={headerMediaUrl} alt="Header" className="w-20 h-20 object-cover rounded-xl border border-stone-200" />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-lg hover:bg-stone-50"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={() => onHeaderMediaUrlChange(undefined)}
                  className="px-3 py-1.5 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-lg text-rose-700 hover:bg-rose-50"
                >
                  Remove
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadProgress !== null}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 p-3 border-2 border-dashed border-stone-300 rounded-xl text-stone-500 hover:border-stone-400 hover:text-stone-700 text-xs font-sans disabled:opacity-60"
            >
              {uploadProgress !== null ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Uploading… {uploadProgress}%</span>
                </>
              ) : (
                <>
                  <Upload size={14} />
                  <span>Upload image (JPG/PNG, up to 5 MB)</span>
                </>
              )}
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png"
            className="hidden"
            onChange={e => {
              const file = e.target.files?.[0];
              if (file) void handleFileSelect(file);
              e.target.value = '';
            }}
          />
          <p className="text-[10px] text-allura-muted mt-1">1200×628 recommended.</p>
          {(uploadError || fieldError(fieldErrors, 'headerMediaUrl')) && (
            <p className="text-[11px] text-rose-600 mt-1">{uploadError || fieldError(fieldErrors, 'headerMediaUrl')}</p>
          )}
        </div>
      )}

      {headerFormat === 'TEXT' && headerVariableCount > 0 && (
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-[10px] uppercase font-bold text-stone-500">Header value *</label>
            <InsertNameButton onInsert={() => insertIntoHeader(NAME_TOKEN)} />
          </div>
          <input
            ref={headerInputRef}
            type="text"
            maxLength={60}
            value={headerText || ''}
            onChange={e => onHeaderTextChange(e.target.value)}
            onKeyDown={blockEnter}
            style={{ fontSize: 16 }}
            className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
          />
          <p className="text-[10px] text-allura-muted mt-1">{(headerText || '').length}/60</p>
          {fieldError(fieldErrors, 'headerText') && (
            <p className="text-[11px] text-rose-600 mt-1">{fieldError(fieldErrors, 'headerText')}</p>
          )}
        </div>
      )}

      {/* Body */}
      <div className="space-y-3">
        <div>
          <label className="block text-[10px] uppercase font-bold text-stone-500 mb-1">Message body</label>
          <p className="text-[10px] text-allura-muted mb-1.5">
            The message text is approved by Meta and can't be edited. You can change the highlighted values below.
          </p>
          <HighlightedBody
            text={template.body.text}
            bodyValues={bodyValues}
            className="text-xs text-stone-600 font-sans whitespace-pre-line bg-stone-50 border border-stone-200 rounded-xl p-3"
          />
        </div>
        {Array.from({ length: template.body.variableCount }).map((_, i) => {
          if (i === 0) {
            return (
              <NameVariableControl
                key={i}
                resetKey={`${resetKey}-0`}
                value={bodyValues[0] ?? NAME_TOKEN}
                onChange={v => setBodyValue(0, v)}
                fieldErrorText={fieldError(fieldErrors, 'bodyValues.0')}
                templateGreetsAlready={templateGreetsBeforeName(template.body.text)}
              />
            );
          }
          const value = bodyValues[i] ?? '';
          const warning = lineWarning(value);
          return (
            <div key={i}>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[10px] uppercase font-bold text-stone-500">{`{{${i + 1}}}`} *</label>
                <InsertNameButton onInsert={() => insertIntoBody(i, NAME_TOKEN)} />
              </div>
              <input
                ref={el => { bodyInputRefs.current[i] = el; }}
                type="text"
                required
                maxLength={1000}
                value={value}
                onChange={e => setBodyValue(i, e.target.value)}
                onBlur={() => trimOnBlur(i)}
                onKeyDown={blockEnter}
                style={{ fontSize: 16 }}
                className={`w-full min-h-[44px] p-2.5 bg-stone-50 border rounded-xl focus:outline-none focus:border-stone-800 ${
                  fieldError(fieldErrors, `bodyValues.${i}`) ? 'border-red-400' : 'border-stone-200'
                }`}
              />
              <div className="flex items-center justify-between mt-1">
                <span className="text-[10px] text-allura-muted">{value.length}/1000</span>
                {warning && <span className="text-[10px] text-amber-700">{warning}</span>}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                {QUICK_EMOJIS.map(e => (
                  <button
                    key={e}
                    type="button"
                    onClick={() => insertIntoBody(i, e)}
                    aria-label={`Insert ${e}`}
                    className="w-9 h-9 flex items-center justify-center text-base bg-stone-50 border border-stone-200 rounded-lg hover:bg-stone-100"
                    style={{ fontFamily: EMOJI_SAFE_FONT }}
                  >
                    {e}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => saveSnippet(i)}
                  title="Save as snippet"
                  aria-label="Save as snippet"
                  className="w-9 h-9 flex items-center justify-center bg-stone-50 border border-stone-200 rounded-lg hover:bg-stone-100 text-stone-500"
                >
                  <Bookmark size={14} />
                </button>
                {snippets.length > 0 && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setSnippetMenuFor(snippetMenuFor === i ? null : i)}
                      className="h-9 px-2.5 flex items-center text-[11px] font-sans font-semibold bg-stone-50 border border-stone-200 rounded-lg hover:bg-stone-100 text-stone-600"
                    >
                      Snippets
                    </button>
                    {snippetMenuFor === i && (
                      <div className="absolute z-10 mt-1 left-0 bg-white border border-stone-200 rounded-xl shadow-lg py-1 w-56 max-h-56 overflow-y-auto">
                        {snippets.map(s => (
                          <div key={s.name} className="flex items-center justify-between px-3 py-2 hover:bg-stone-50 text-xs font-sans">
                            <button
                              type="button"
                              onClick={() => { setBodyValue(i, s.text); setSnippetMenuFor(null); }}
                              className="flex-1 text-left truncate"
                              title={s.text}
                            >
                              {s.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteSnippet(s.name)}
                              aria-label={`Delete snippet ${s.name}`}
                              className="text-rose-500 hover:text-rose-700 ml-2"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {fieldError(fieldErrors, `bodyValues.${i}`) && (
                <p className="text-[11px] text-rose-600 mt-1">{fieldError(fieldErrors, `bodyValues.${i}`)}</p>
              )}
            </div>
          );
        })}
      </div>

      {/* Buttons */}
      {!!template.buttons?.length && (
        <div className="space-y-3">
          <label className="block text-[10px] uppercase font-bold text-stone-500">Buttons</label>
          {template.buttons.map(button => {
            if (button.type === 'URL' && button.dynamic) {
              const prefix = button.urlPrefix || `${storefrontOrigin}/`;
              return (
                <div key={button.index}>
                  <p className="text-[11px] font-sans font-semibold text-stone-700 mb-1">{button.text || 'Visit website'}</p>
                  <label className="block text-[10px] text-stone-400 mb-1">Link ending</label>
                  <div className="flex items-stretch rounded-xl border border-stone-200 bg-stone-50 overflow-hidden">
                    <span className="px-3 py-2.5 text-xs text-stone-400 font-mono truncate max-w-[45%] flex items-center" title={prefix}>
                      {prefix}
                    </span>
                    <input
                      type="text"
                      value={getButtonValue(button.index)}
                      onChange={e => setButtonValue(button.index, e.target.value)}
                      onBlur={() => stripButtonValue(button.index)}
                      onKeyDown={blockEnter}
                      style={{ fontSize: 16 }}
                      className="flex-1 min-w-0 min-h-[44px] p-2.5 bg-white focus:outline-none"
                    />
                  </div>
                  {getButtonValue(button.index).includes(NAME_TOKEN) && (
                    <p className="text-[11px] text-amber-700 mt-1">{NAME_TOKEN} is not replaced in links or coupon codes.</p>
                  )}
                  {fieldError(fieldErrors, `buttonValues.${button.index}`) && (
                    <p className="text-[11px] text-rose-600 mt-1">{fieldError(fieldErrors, `buttonValues.${button.index}`)}</p>
                  )}
                </div>
              );
            }
            if (button.type === 'COPY_CODE') {
              return (
                <div key={button.index}>
                  <p className="text-[11px] font-sans font-semibold text-stone-700 mb-1">{button.text || 'Copy code'}</p>
                  <label className="block text-[10px] text-stone-400 mb-1">Coupon code</label>
                  <select
                    value={couponCode || ''}
                    onChange={e => handleCouponChange(e.target.value)}
                    style={{ fontSize: 16 }}
                    className={`w-full min-h-[44px] p-2.5 bg-stone-50 border rounded-xl focus:outline-none focus:border-stone-800 ${
                      fieldError(fieldErrors, 'couponCode') ? 'border-red-400' : 'border-stone-200'
                    }`}
                  >
                    <option value="">{activeCoupons.length ? 'Select a coupon…' : 'No active coupons'}</option>
                    {activeCoupons.map(c => (
                      <option key={c.id} value={c.code}>
                        {c.code}{c.discountType && c.discountValue ? ` — ${c.discountType === 'Percentage' ? `${c.discountValue}% off` : `₹${c.discountValue} off`}` : ''}
                      </option>
                    ))}
                  </select>
                  {activeCoupons.length === 0 && (
                    <p className="text-[10px] text-amber-700 mt-1">No active coupons right now. Create the coupon in Admin → Coupons first.</p>
                  )}
                  {fieldError(fieldErrors, 'couponCode') && (
                    <p className="text-[11px] text-rose-600 mt-1">{fieldError(fieldErrors, 'couponCode')}</p>
                  )}
                </div>
              );
            }
            // QUICK_REPLY — preview only, nothing to fill
            return (
              <p key={button.index} className="text-[11px] text-stone-400 font-sans">
                Button: {button.text || 'Quick reply'} (no input needed)
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
};
