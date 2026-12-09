import React from 'react';
import type { WhatsAppTemplate, WhatsAppButtonValue } from '../../../types/whatsappCampaign';

interface WhatsAppPreviewProps {
  template: WhatsAppTemplate | null;
  headerMediaUrl?: string;
  headerText?: string;
  bodyValues: string[];
  buttonValues: WhatsAppButtonValue[];
}

/** Keeps emoji glyphs crisp on Windows Chrome instead of rendering as a broken box. */
const EMOJI_SAFE_FONT = 'inherit, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const NAME_TOKEN = '{name}';

const CustomerNameChip: React.FC = () => (
  <span className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded bg-[#561C08]/15 text-[#561C08] font-semibold text-xs align-baseline">
    Customer name
  </span>
);

/** Renders text with any literal `{name}` tokens replaced by the highlighted "Customer name" chip. */
const TextWithCustomerNameChip: React.FC<{ text: string }> = ({ text }) => {
  if (!text.includes(NAME_TOKEN)) return <>{text}</>;
  const segments = text.split(NAME_TOKEN);
  return (
    <>
      {segments.map((seg, i) => (
        <React.Fragment key={i}>
          {seg}
          {i < segments.length - 1 && <CustomerNameChip />}
        </React.Fragment>
      ))}
    </>
  );
};

/** {{1}}, {{2}}, … highlighted: {{1}} (or any {name} value) renders as the "Customer name" chip. */
const HighlightedPreviewBody: React.FC<{ text: string; bodyValues: string[] }> = ({
  text,
  bodyValues,
}) => {
  const parts = (text || '').split(/(\{\{\d+\}\})/g);
  return (
    <p className="whitespace-pre-line leading-snug text-sm text-stone-800" style={{ fontFamily: EMOJI_SAFE_FONT }}>
      {parts.map((part, i) => {
        const match = part.match(/^\{\{(\d+)\}\}$/);
        if (!match) return <TextWithCustomerNameChip key={i} text={part} />;
        const varNum = Number(match[1]);
        const idx = varNum - 1;
        const raw = bodyValues[idx];

        if (varNum === 1 && (!raw || raw === NAME_TOKEN)) {
          return <CustomerNameChip key={i} />;
        }

        const filled = !!raw?.trim();
        if (!filled) {
          return (
            <span key={i} className="bg-amber-200/70 text-amber-900 font-semibold rounded px-1">
              {part}
            </span>
          );
        }

        return (
          <span key={i} className="bg-[#561C08]/10 text-[#561C08] font-semibold rounded px-0.5">
            <TextWithCustomerNameChip text={raw!} />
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

/** Light-only WhatsApp-style chat bubble preview, built client-side from the template + typed values. */
export const WhatsAppPreview: React.FC<WhatsAppPreviewProps> = ({
  template,
  headerMediaUrl,
  headerText,
  bodyValues,
  buttonValues,
}) => {
  if (!template) {
    return (
      <div className="flex items-center justify-center h-48 text-xs text-allura-muted font-sans border border-dashed border-allura-border rounded-2xl px-4 text-center">
        Pick a message layout to see the preview
      </div>
    );
  }

  const headerFormat = template.header?.format;

  return (
    <div className="max-w-[320px] mx-auto">
      <div className="bg-[#E5DDD5] rounded-2xl p-3">
        <div className="bg-white rounded-xl rounded-tl-sm shadow-sm p-0 overflow-hidden">
          {headerFormat === 'IMAGE' && (
            headerMediaUrl ? (
              <img src={headerMediaUrl} alt="Header" className="w-full aspect-[1200/628] object-cover" />
            ) : (
              <div className="w-full aspect-[1200/628] bg-stone-100 flex items-center justify-center text-stone-400 text-xs font-sans">
                Header image
              </div>
            )
          )}
          <div className="p-3 space-y-1.5">
            {headerFormat === 'TEXT' && (
              <p className="text-sm font-bold text-stone-900" style={{ fontFamily: EMOJI_SAFE_FONT }}>
                {(template.header?.variableCount ?? 0) > 0
                  ? (headerText ? <TextWithCustomerNameChip text={headerText} /> : '{{1}}')
                  : (template.header?.text || '')}
              </p>
            )}
            <HighlightedPreviewBody text={template.body.text} bodyValues={bodyValues} />
            {template.footer && (
              <p className="text-[11px] text-stone-400" style={{ fontFamily: EMOJI_SAFE_FONT }}>
                {template.footer}
              </p>
            )}
            <p className="text-[10px] text-stone-400 text-right">12:00 pm</p>
          </div>
        </div>
        {!!template.buttons?.length && (
          <div className="mt-1.5 bg-white rounded-xl shadow-sm divide-y divide-stone-100 overflow-hidden">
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
