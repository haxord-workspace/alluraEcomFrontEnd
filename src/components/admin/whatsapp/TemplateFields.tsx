import React, { useRef, useState } from 'react';
import { uploadWhatsAppCampaignImage, whatsappCampaignErrorMessage } from '../../../service/whatsappCampaigns';
import { useAdmin } from '../../../context/AdminContext';
import { readLocal, writeLocal, removeLocal } from '../../../utils/whatsappLocalStore';
import type { Coupon } from '../../../types';
import type { WhatsAppTemplate, WhatsAppButtonValue } from '../../../types/whatsappCampaign';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const NAME_TOKEN = '{name}';
const EMOJI_SAFE_FONT = 'inherit, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

interface SnippetEntry {
  name: string;
  text: string;
}

interface TemplateFieldsProps {
  template: WhatsAppTemplate;
  /** Changes whenever a different campaign/template is loaded, so internal state resets cleanly. */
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
  storefrontOrigin: string;
  collectionLinkOptions: { name: string; slug: string }[];
  categoryLinkOptions: { name: string; slug: string }[];
  previousHeaderImages: string[];
}

const stripLeadingSlash = (value: string) => value.replace(/^\/+/, '');
const fieldError = (errors: Record<string, string>, path: string) => errors[path];

const blockEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') e.preventDefault();
};

const lineWarning = (value: string): string | null => {
  if (/[\n\t]/.test(value)) return 'Line breaks and tabs are not allowed.';
  if (/ {5,}/.test(value)) return 'Avoid more than 4 extra spaces in a row.';
  if (/^\s|\s$/.test(value)) return 'Extra spaces at the start or end will be removed.';
  return null;
};

/** Derives a plain label from the words right around {{n}} in the template body. */
const labelFromSurroundingWords = (bodyText: string, varNumber: number): string => {
  const token = `{{${varNumber}}}`;
  const idx = bodyText.indexOf(token);
  if (idx === -1) return `Blank ${varNumber}`;
  const before = bodyText
    .slice(Math.max(0, idx - 36), idx)
    .split('\n')
    .pop()
    ?.replace(/\{\{\d+\}\}/g, '')
    .trim()
    .replace(/[:\-–—.,!?]+$/, '')
    .trim();
  const after = bodyText
    .slice(idx + token.length, idx + token.length + 28)
    .split('\n')[0]
    ?.replace(/\{\{\d+\}\}/g, '')
    .trim()
    .replace(/^[:\-–—.,!?]+/, '')
    .trim();

  if (before && before.length >= 2) {
    const words = before.split(/\s+/).slice(-4).join(' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  if (after && after.length >= 2) {
    const words = after.split(/\s+/).slice(0, 4).join(' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  return `Blank ${varNumber}`;
};

const isDateLikeLabel = (label: string): boolean => /\b(date|till|end|until|expires|valid)\b/i.test(label);

const formatPickerDate = (isoDate: string): string => {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};

/** Renders the read-only template body with {{1}} as a "Customer name" chip and {{2}}..{{n}} highlighted. */
const HighlightedBody: React.FC<{ text: string; bodyValues: string[] }> = ({ text, bodyValues }) => {
  const parts = text.split(/(\{\{\d+\}\})/g);
  return (
    <p
      className="text-xs text-stone-700 font-sans whitespace-pre-line bg-stone-50 border border-stone-200 rounded-xl p-3.5 leading-relaxed"
      style={{ fontFamily: EMOJI_SAFE_FONT }}
    >
      {parts.map((part, i) => {
        const match = part.match(/^\{\{(\d+)\}\}$/);
        if (!match) return <React.Fragment key={i}>{part}</React.Fragment>;
        const varNum = Number(match[1]);
        const idx = varNum - 1;
        if (varNum === 1) {
          return (
            <span
              key={i}
              className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded bg-[#561C08]/15 text-[#561C08] font-semibold text-[11px]"
            >
              Customer name
            </span>
          );
        }
        const filled = !!bodyValues[idx]?.trim();
        return (
          <span
            key={i}
            className={
              filled
                ? 'bg-[#561C08]/10 text-[#561C08] font-semibold rounded px-1'
                : 'bg-amber-200/70 text-amber-900 font-semibold rounded px-1'
            }
          >
            {part}
          </span>
        );
      })}
    </p>
  );
};

const LinkEndingControl: React.FC<{
  id?: string;
  resetKey: string;
  value: string;
  onChange: (value: string) => void;
  options: { name: string; slug: string; group: string }[];
  fieldErrorText?: string;
}> = ({ id, resetKey, value, onChange, options, fieldErrorText }) => {
  const isKnown = (v: string) => options.some(o => o.slug === v);
  const [mode, setMode] = useState<'list' | 'custom'>(() => (value && !isKnown(value) ? 'custom' : 'list'));
  const [customValue, setCustomValue] = useState(() => (value && !isKnown(value) ? value : ''));
  const lastResetKey = useRef(resetKey);
  if (lastResetKey.current !== resetKey) {
    lastResetKey.current = resetKey;
    const custom = !!value && !isKnown(value);
    setMode(custom ? 'custom' : 'list');
    setCustomValue(custom ? value : '');
  }

  return (
    <div>
      <select
        id={id}
        value={mode === 'list' ? value : '__other__'}
        onChange={e => {
          if (e.target.value === '__other__') {
            setMode('custom');
            onChange(customValue);
          } else {
            setMode('list');
            onChange(e.target.value);
          }
        }}
        style={{ fontSize: 16 }}
        className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
      >
        <option value="">Choose a page…</option>
        {['Collections', 'Categories'].map(group => {
          const inGroup = options.filter(o => o.group === group);
          if (!inGroup.length) return null;
          return (
            <optgroup key={group} label={group}>
              {inGroup.map(o => (
                <option key={o.slug} value={o.slug}>
                  {o.name}
                </option>
              ))}
            </optgroup>
          );
        })}
        <option value="__other__">Other link…</option>
      </select>
      {mode === 'custom' && (
        <input
          type="text"
          value={customValue}
          onChange={e => {
            const next = stripLeadingSlash(e.target.value);
            setCustomValue(next);
            onChange(next);
          }}
          onBlur={() => {
            const trimmed = customValue.trim();
            if (trimmed !== customValue) {
              setCustomValue(trimmed);
              onChange(trimmed);
            }
          }}
          onKeyDown={blockEnter}
          placeholder="Type the page path, e.g. shop/new-arrivals"
          style={{ fontSize: 16 }}
          className="w-full mt-2 min-h-[44px] p-2.5 bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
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
  collectionLinkOptions,
  categoryLinkOptions,
  previousHeaderImages,
}) => {
  const linkOptions = [
    ...collectionLinkOptions.map(o => ({ ...o, group: 'Collections' })),
    ...categoryLinkOptions.map(o => ({ ...o, group: 'Categories' })),
  ];
  const { currentAdmin } = useAdmin();
  const adminId = currentAdmin?.id || '';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [snippets, setSnippets] = useState<SnippetEntry[]>(() => readLocal(adminId, 'snippets', []));
  const [snippetMenuFor, setSnippetMenuFor] = useState<number | null>(null);
  const [isDraggingHeaderImage, setIsDraggingHeaderImage] = useState(false);
  const [showPreviousImages, setShowPreviousImages] = useState(false);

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

  const saveSnippet = (index: number) => {
    const text = (bodyValues[index] ?? '').trim();
    if (!text) return;
    const snippetName = window.prompt('Name this snippet:', text.slice(0, 20));
    if (!snippetName) return;
    const next = [...snippets.filter(s => s.name !== snippetName), { name: snippetName, text }];
    setSnippets(next);
    writeLocal(adminId, 'snippets', next);
  };

  const deleteSnippet = (snippetName: string) => {
    const next = snippets.filter(s => s.name !== snippetName);
    setSnippets(next);
    if (next.length === 0) removeLocal(adminId, 'snippets');
    else writeLocal(adminId, 'snippets', next);
  };

  const setButtonValue = (index: number, value: string) => {
    const existing = buttonValues.filter(v => v.index !== index);
    onButtonValuesChange([...existing, { index, value }]);
  };

  const getButtonValue = (index: number) => buttonValues.find(v => v.index === index)?.value ?? '';

  const handleCouponChange = (code: string) => {
    onCouponCodeChange(code || undefined);
    if (template.name === 'coupon_offer' && code) {
      const next = [...bodyValues];
      next[2] = code;
      onBodyValuesChange(next);
    }
  };

  const handleFileSelect = async (file: File) => {
    setUploadError(null);
    if (!/^image\/(jpeg|png)$/.test(file.type)) {
      setUploadError('Only JPG or PNG images are accepted.');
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

  const var1Value = bodyValues[0] ?? NAME_TOKEN;
  const hasCustomVar1 = template.body.variableCount > 0 && var1Value !== NAME_TOKEN;

  return (
    <div className="space-y-5">
      {/* Header image */}
      {headerFormat === 'IMAGE' && (
        <div id="wa-field-header-image">
          <label className="block text-[10px] uppercase font-bold text-stone-500 mb-1">Header image *</label>
          {headerMediaUrl ? (
            <div className="flex items-center gap-3 flex-wrap">
              <img src={headerMediaUrl} alt="Header" className="w-20 h-20 object-cover rounded-xl border border-stone-200" />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-2 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-lg hover:bg-stone-50"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={() => onHeaderMediaUrlChange(undefined)}
                  className="px-3 py-2 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-lg text-rose-700 hover:bg-rose-50"
                >
                  Remove
                </button>
              </div>
            </div>
          ) : (
            <div
              onDragOver={e => {
                e.preventDefault();
                setIsDraggingHeaderImage(true);
              }}
              onDragLeave={() => setIsDraggingHeaderImage(false)}
              onDrop={e => {
                e.preventDefault();
                setIsDraggingHeaderImage(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFileSelect(file);
              }}
            >
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadProgress !== null}
                className={`w-full min-h-[44px] flex items-center justify-center p-3 border-2 border-dashed rounded-xl text-xs font-sans disabled:opacity-60 ${
                  isDraggingHeaderImage
                    ? 'border-[#561C08] bg-[#561C08]/5 text-[#561C08]'
                    : 'border-stone-300 text-stone-600 hover:border-stone-400 hover:text-stone-800'
                }`}
              >
                {uploadProgress !== null
                  ? `Uploading… ${uploadProgress}%`
                  : isDraggingHeaderImage
                    ? 'Drop image to upload'
                    : 'Upload or drag in an image (JPG/PNG, up to 5 MB)'}
              </button>
              {previousHeaderImages.length > 0 && uploadProgress === null && (
                <button
                  type="button"
                  onClick={() => setShowPreviousImages(o => !o)}
                  className="mt-1.5 min-h-[36px] text-xs font-sans font-semibold text-[#561C08] hover:underline"
                >
                  {showPreviousImages ? 'Hide previous campaign images' : 'Choose from previous campaigns'}
                </button>
              )}
              {showPreviousImages && (
                <div className="mt-1.5 flex gap-2 overflow-x-auto pb-1">
                  {previousHeaderImages.map(url => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => {
                        onHeaderMediaUrlChange(url);
                        setShowPreviousImages(false);
                      }}
                      className="shrink-0 w-16 h-16 rounded-lg overflow-hidden border border-stone-200 hover:border-stone-400"
                    >
                      <img src={url} alt="Previous header" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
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
          <p className="text-[11px] text-allura-muted mt-1">1200×628 recommended.</p>
          {(uploadError || fieldError(fieldErrors, 'headerMediaUrl')) && (
            <p className="text-[11px] text-rose-600 mt-1">{uploadError || fieldError(fieldErrors, 'headerMediaUrl')}</p>
          )}
        </div>
      )}

      {/* Dynamic text header */}
      {headerFormat === 'TEXT' && headerVariableCount > 0 && (
        <div>
          <label htmlFor="wa-field-header-text" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
            Header text *
          </label>
          <input
            id="wa-field-header-text"
            type="text"
            maxLength={60}
            value={headerText || ''}
            onChange={e => onHeaderTextChange(e.target.value)}
            onBlur={() => {
              const trimmed = (headerText || '').trim();
              if (trimmed !== (headerText || '')) onHeaderTextChange(trimmed);
            }}
            onKeyDown={blockEnter}
            style={{ fontSize: 16 }}
            className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
          />
          <p className="text-[11px] text-allura-muted mt-1">{(headerText || '').length}/60 characters</p>
          {fieldError(fieldErrors, 'headerText') && (
            <p className="text-[11px] text-rose-600 mt-1">{fieldError(fieldErrors, 'headerText')}</p>
          )}
        </div>
      )}

      {/* Read-only message body reference */}
      <div className="space-y-2.5">
        <div>
          <p className="text-[10px] uppercase font-bold text-stone-500 mb-1">Approved message</p>
          <p className="text-[11px] text-allura-muted mb-2">
            Each customer&apos;s own first name is added automatically. If a customer has no name, it says &lsquo;there&rsquo;.
          </p>
          <HighlightedBody text={template.body.text} bodyValues={bodyValues} />
        </div>

        {/* If an older draft has custom text in {{1}}, show it read-only with a one-tap reset */}
        {hasCustomVar1 && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] uppercase font-bold text-amber-900">Saved text for customer name</p>
              <p className="text-xs text-amber-950 font-sans break-words">{var1Value}</p>
            </div>
            <button
              type="button"
              onClick={() => setBodyValue(0, NAME_TOKEN)}
              className="px-3 py-1.5 min-h-[36px] text-xs font-sans font-semibold bg-white border border-amber-300 rounded-lg text-amber-900 hover:bg-amber-100"
            >
              Remove custom text
            </button>
          </div>
        )}

        {/* Variables 2..n */}
        {Array.from({ length: template.body.variableCount }).map((_, i) => {
          if (i === 0) return null; // {{1}} is automatic {name}
          const value = bodyValues[i] ?? '';
          const warning = lineWarning(value);
          const label = labelFromSurroundingWords(template.body.text, i + 1);
          const showDateHelper = isDateLikeLabel(label);

          return (
            <div key={i} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={`wa-field-body-${i}`} className="block text-xs font-sans font-semibold text-stone-700">
                  {label} <span className="text-stone-400 font-normal">({`{{${i + 1}}}`})</span> *
                </label>
                {showDateHelper && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-sans text-[#561C08]">
                    <span>Pick date:</span>
                    <input
                      type="date"
                      aria-label={`Pick date for ${label}`}
                      onChange={e => {
                        if (e.target.value) setBodyValue(i, formatPickerDate(e.target.value));
                      }}
                      style={{ fontSize: 16 }}
                      className="px-2 py-1 min-h-[36px] border border-stone-200 rounded-lg bg-white text-xs"
                    />
                  </label>
                )}
              </div>

              <input
                id={`wa-field-body-${i}`}
                type="text"
                required
                maxLength={1000}
                value={value}
                onChange={e => setBodyValue(i, e.target.value)}
                onBlur={() => trimOnBlur(i)}
                onKeyDown={blockEnter}
                style={{ fontSize: 16, fontFamily: EMOJI_SAFE_FONT }}
                className={`w-full min-h-[44px] p-2.5 bg-stone-50 border rounded-xl focus:outline-none focus:border-stone-800 ${
                  fieldError(fieldErrors, `bodyValues.${i}`) ? 'border-red-400' : 'border-stone-200'
                }`}
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-allura-muted">{value.length}/1000 characters</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => saveSnippet(i)}
                    disabled={!value.trim()}
                    className="px-2.5 py-1 min-h-[32px] text-[11px] font-sans font-semibold border border-stone-200 rounded-lg text-stone-600 hover:bg-stone-50 disabled:opacity-40"
                  >
                    Save snippet
                  </button>
                  {snippets.length > 0 && (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setSnippetMenuFor(snippetMenuFor === i ? null : i)}
                        className="px-2.5 py-1 min-h-[32px] text-[11px] font-sans font-semibold border border-stone-200 rounded-lg text-stone-600 hover:bg-stone-50"
                      >
                        Snippets ({snippets.length})
                      </button>
                      {snippetMenuFor === i && (
                        <div className="absolute right-0 z-10 mt-1 bg-white border border-stone-200 rounded-xl shadow-lg py-1 w-56 max-h-56 overflow-y-auto">
                          {snippets.map(s => (
                            <div
                              key={s.name}
                              className="flex items-center justify-between px-3 py-2 hover:bg-stone-50 text-xs font-sans"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setBodyValue(i, s.text);
                                  setSnippetMenuFor(null);
                                }}
                                className="flex-1 text-left truncate"
                                title={s.text}
                              >
                                {s.name}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteSnippet(s.name)}
                                className="text-rose-600 hover:underline ml-2 text-[11px]"
                              >
                                Delete
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {warning && <p className="text-[11px] text-amber-700">{warning}</p>}
              {fieldError(fieldErrors, `bodyValues.${i}`) && (
                <p className="text-[11px] text-rose-600">{fieldError(fieldErrors, `bodyValues.${i}`)}</p>
              )}
            </div>
          );
        })}
      </div>

      {/* Buttons */}
      {!!template.buttons?.length && (
        <div className="space-y-3">
          <p className="text-[10px] uppercase font-bold text-stone-500">Buttons</p>
          {template.buttons.map(button => {
            if (button.type === 'URL' && button.dynamic) {
              const prefix = button.urlPrefix || `${storefrontOrigin}/`;
              return (
                <div key={button.index}>
                  <p className="text-xs font-sans font-semibold text-stone-700 mb-1">
                    {button.text || 'Visit website'}
                  </p>
                  <label htmlFor={`wa-field-button-${button.index}`} className="block text-[11px] text-stone-500 mb-1">
                    Link ending ({prefix}…)
                  </label>
                  <LinkEndingControl
                    id={`wa-field-button-${button.index}`}
                    resetKey={`${resetKey}-link-${button.index}`}
                    value={getButtonValue(button.index)}
                    onChange={v => setButtonValue(button.index, v)}
                    options={linkOptions}
                    fieldErrorText={fieldError(fieldErrors, `buttonValues.${button.index}`)}
                  />
                </div>
              );
            }
            if (button.type === 'COPY_CODE') {
              return (
                <div key={button.index}>
                  <p className="text-xs font-sans font-semibold text-stone-700 mb-1">
                    {button.text || 'Copy code'}
                  </p>
                  <label htmlFor="wa-field-coupon" className="block text-[11px] text-stone-500 mb-1">
                    Coupon code
                  </label>
                  <select
                    id="wa-field-coupon"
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
                        {c.code}
                        {c.discountType && c.discountValue
                          ? ` — ${c.discountType === 'Percentage' ? `${c.discountValue}% off` : `₹${c.discountValue} off`}`
                          : ''}
                      </option>
                    ))}
                  </select>
                  {activeCoupons.length === 0 && (
                    <p className="text-[11px] text-amber-700 mt-1">
                      No active coupons right now. Create the coupon in Admin → Coupons first.
                    </p>
                  )}
                  {fieldError(fieldErrors, 'couponCode') && (
                    <p className="text-[11px] text-rose-600 mt-1">{fieldError(fieldErrors, 'couponCode')}</p>
                  )}
                </div>
              );
            }
            return (
              <p key={button.index} className="text-xs text-stone-500 font-sans">
                Button: {button.text || 'Quick reply'} (no input needed)
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
};
