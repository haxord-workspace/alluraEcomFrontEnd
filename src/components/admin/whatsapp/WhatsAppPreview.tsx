import React from 'react';
import { ImageIcon } from 'lucide-react';
import type { WhatsAppTemplate, WhatsAppButtonValue } from '../../../types/whatsappCampaign';

interface WhatsAppPreviewProps {
  template: WhatsAppTemplate | null;
  headerMediaUrl?: string;
  headerText?: string;
  bodyValues: string[];
  buttonValues: WhatsAppButtonValue[];
  /** Replaces {name} in the preview; a real customer's first name, chosen via "Preview as". */
  previewName?: string;
  theme?: 'light' | 'dark';
}

/** Keeps emoji glyphs crisp on Windows Chrome instead of rendering as a broken box. */
const EMOJI_SAFE_FONT = 'inherit, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

const NAME_MAX_LENGTH = 30;

/** Mirrors the backend's {name} rule for the preview: blank becomes "there", cut at 30 characters. */
const effectivePreviewName = (previewName: string): string => {
  const trimmed = previewName.trim();
  if (!trimmed) return 'there';
  return trimmed.slice(0, NAME_MAX_LENGTH);
};

/** {{1}}, {{2}}, … highlighted: accent when filled, amber when still empty; {name} shown as the preview name. */
const HighlightedPreviewBody: React.FC<{ text: string; bodyValues: string[]; previewName: string; textClass: string }> = ({
  text,
  bodyValues,
  previewName,
  textClass,
}) => {
  const name = effectivePreviewName(previewName);
  const withName = (text || '').split('{name}').join(name);
  const parts = withName.split(/(\{\{\d+\}\})/g);
  return (
    <p className={`whitespace-pre-line leading-snug ${textClass}`} style={{ fontFamily: EMOJI_SAFE_FONT }}>
      {parts.map((part, i) => {
        const match = part.match(/^\{\{(\d+)\}\}$/);
        if (!match) return <React.Fragment key={i}>{part}</React.Fragment>;
        const idx = Number(match[1]) - 1;
        const raw = bodyValues[idx];
        const filled = !!raw?.trim();
        const shown = filled ? raw!.split('{name}').join(name) : part;
        return (
          <span key={i} className={filled ? 'bg-[#561C08]/10 text-[#561C08] font-semibold rounded px-0.5' : 'bg-amber-200/70 text-amber-900 font-semibold rounded px-0.5'}>
            {shown}
          </span>
        );
      })}
    </p>
  );
};

const buttonLabel = (button: { type: string; text?: string }, values: WhatsAppButtonValue[], index: number) => {
  if (button.type === 'COPY_CODE') {
    const code = values.find(v => v.index === index)?.value;
    return code ? `Copy code: ${code}` : (button.text || 'Copy code');
  }
  return button.text || (button.type === 'QUICK_REPLY' ? 'Quick reply' : 'Open link');
};

/** WhatsApp-style chat bubble preview, built client-side from the template + typed values. */
export const WhatsAppPreview: React.FC<WhatsAppPreviewProps> = ({
  template,
  headerMediaUrl,
  headerText,
  bodyValues,
  buttonValues,
  previewName = '',
  theme = 'light',
}) => {
  if (!template) {
    return (
      <div className="flex items-center justify-center h-48 text-xs text-allura-muted font-sans border border-dashed border-allura-border rounded-2xl">
        Pick a template to see the preview
      </div>
    );
  }

  const headerFormat = template.header?.format;
  const isDark = theme === 'dark';
  const chatBg = isDark ? 'bg-[#0b141a]' : 'bg-[#E5DDD5]';
  const bubbleBg = isDark ? 'bg-[#202c33]' : 'bg-white';
  const bodyText = isDark ? 'text-stone-100' : 'text-stone-800';
  const headerText2 = isDark ? 'text-stone-50' : 'text-stone-900';
  const footerText = isDark ? 'text-stone-400' : 'text-stone-400';

  return (
    <div className="max-w-[320px] mx-auto">
      <div className={`${chatBg} rounded-2xl p-3`}>
        <div className={`${bubbleBg} rounded-xl rounded-tl-sm shadow-sm p-0 overflow-hidden`}>
          {headerFormat === 'IMAGE' && (
            headerMediaUrl ? (
              <img src={headerMediaUrl} alt="Header" className="w-full aspect-[1200/628] object-cover" />
            ) : (
              <div className="w-full aspect-[1200/628] bg-stone-100 flex items-center justify-center text-stone-400">
                <ImageIcon size={28} />
              </div>
            )
          )}
          <div className="p-3 space-y-1.5">
            {headerFormat === 'TEXT' && (
              <p className={`text-sm font-bold ${headerText2}`} style={{ fontFamily: EMOJI_SAFE_FONT }}>
                {(template.header?.variableCount ?? 0) > 0
                  ? (headerText ? headerText.split('{name}').join(effectivePreviewName(previewName)) : '{{1}}')
                  : (template.header?.text || '')}
              </p>
            )}
            <HighlightedPreviewBody text={template.body.text} bodyValues={bodyValues} previewName={previewName} textClass={`text-sm ${bodyText}`} />
            {template.footer && (
              <p className={`text-[11px] ${footerText}`} style={{ fontFamily: EMOJI_SAFE_FONT }}>{template.footer}</p>
            )}
            <p className="text-[10px] text-stone-400 text-right">12:00 pm</p>
          </div>
        </div>
        {!!template.buttons?.length && (
          <div className={`mt-1.5 ${bubbleBg} rounded-xl shadow-sm divide-y ${isDark ? 'divide-white/10' : 'divide-stone-100'} overflow-hidden`}>
            {template.buttons.map(button => (
              <div
                key={button.index}
                className="px-3 py-2 text-center text-[13px] font-medium text-blue-500"
                style={{ fontFamily: EMOJI_SAFE_FONT }}
              >
                {buttonLabel(button, buttonValues, button.index)}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
