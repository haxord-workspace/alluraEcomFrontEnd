import React, { useRef, useState } from 'react';
import { Upload, Loader2 } from 'lucide-react';
import { uploadWhatsAppCampaignImage, whatsappCampaignErrorMessage } from '../../../service/whatsappCampaigns';
import type { Coupon } from '../../../types';
import type { WhatsAppTemplate, WhatsAppButtonValue } from '../../../types/whatsappCampaign';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

interface TemplateFieldsProps {
  template: WhatsAppTemplate;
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
}

const fieldError = (errors: Record<string, string>, path: string) => errors[path];

/** Blocks Enter so a single-line value never turns into a line break the backend will reject. */
const blockEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') e.preventDefault();
};

export const TemplateFields: React.FC<TemplateFieldsProps> = ({
  template,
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
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const setBodyValue = (index: number, value: string) => {
    const next = [...bodyValues];
    next[index] = value;
    onBodyValuesChange(next);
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
      next[2] = code; // {{3}}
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
                  className="px-3 py-1.5 text-xs font-sans font-semibold border border-stone-200 rounded-lg hover:bg-stone-50"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={() => onHeaderMediaUrlChange(undefined)}
                  className="px-3 py-1.5 text-xs font-sans font-semibold border border-stone-200 rounded-lg text-rose-700 hover:bg-rose-50"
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
          <label className="block text-[10px] uppercase font-bold text-stone-500 mb-1">Header value *</label>
          <input
            type="text"
            maxLength={60}
            value={headerText || ''}
            onChange={e => onHeaderTextChange(e.target.value)}
            onKeyDown={blockEnter}
            style={{ fontSize: 16 }}
            className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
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
          <p className="text-xs text-stone-500 font-sans whitespace-pre-line bg-stone-50 border border-stone-200 rounded-xl p-3">
            {template.body.text}
          </p>
        </div>
        {Array.from({ length: template.body.variableCount }).map((_, i) => (
          <div key={i}>
            <label className="block text-[10px] uppercase font-bold text-stone-500 mb-1">{`{{${i + 1}}}`} *</label>
            <input
              type="text"
              required
              maxLength={1000}
              value={bodyValues[i] ?? ''}
              onChange={e => setBodyValue(i, e.target.value)}
              onKeyDown={blockEnter}
              style={{ fontSize: 16 }}
              className={`w-full p-2.5 bg-stone-50 border rounded-xl focus:outline-none focus:border-stone-800 ${
                fieldError(fieldErrors, `bodyValues.${i}`) ? 'border-red-400' : 'border-stone-200'
              }`}
            />
            {i === 0 && (
              <p className="text-[10px] text-allura-muted mt-1">{'{name}'} = each customer's first name. Works in any field.</p>
            )}
            {fieldError(fieldErrors, `bodyValues.${i}`) && (
              <p className="text-[11px] text-rose-600 mt-1">{fieldError(fieldErrors, `bodyValues.${i}`)}</p>
            )}
          </div>
        ))}
      </div>

      {/* Buttons */}
      {!!template.buttons?.length && (
        <div className="space-y-3">
          <label className="block text-[10px] uppercase font-bold text-stone-500">Buttons</label>
          {template.buttons.map(button => {
            if (button.type === 'URL' && button.dynamic) {
              return (
                <div key={button.index}>
                  <label className="block text-[10px] text-stone-400 mb-1">Link ending</label>
                  <div className="flex items-stretch rounded-xl border border-stone-200 bg-stone-50 overflow-hidden">
                    <span className="px-3 py-2.5 text-xs text-stone-400 font-mono truncate max-w-[45%] flex items-center">
                      {button.urlPrefix || ''}
                    </span>
                    <input
                      type="text"
                      value={getButtonValue(button.index)}
                      onChange={e => setButtonValue(button.index, e.target.value)}
                      onKeyDown={blockEnter}
                      style={{ fontSize: 16 }}
                      className="flex-1 min-w-0 p-2.5 bg-white focus:outline-none"
                    />
                  </div>
                  {fieldError(fieldErrors, `buttonValues.${button.index}`) && (
                    <p className="text-[11px] text-rose-600 mt-1">{fieldError(fieldErrors, `buttonValues.${button.index}`)}</p>
                  )}
                </div>
              );
            }
            if (button.type === 'COPY_CODE') {
              return (
                <div key={button.index}>
                  <label className="block text-[10px] text-stone-400 mb-1">Coupon code</label>
                  <select
                    value={couponCode || ''}
                    onChange={e => handleCouponChange(e.target.value)}
                    style={{ fontSize: 16 }}
                    className={`w-full p-2.5 bg-stone-50 border rounded-xl focus:outline-none focus:border-stone-800 ${
                      fieldError(fieldErrors, 'couponCode') ? 'border-red-400' : 'border-stone-200'
                    }`}
                  >
                    <option value="">Select a coupon…</option>
                    {coupons
                      .filter(c => c.status === 'Active')
                      .map(c => (
                        <option key={c.id} value={c.code}>{c.code}</option>
                      ))}
                  </select>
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
