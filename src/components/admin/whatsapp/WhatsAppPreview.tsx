import React from 'react';
import { ImageIcon } from 'lucide-react';
import type { WhatsAppTemplate, WhatsAppButtonValue } from '../../../types/whatsappCampaign';

interface WhatsAppPreviewProps {
  template: WhatsAppTemplate | null;
  headerMediaUrl?: string;
  headerText?: string;
  bodyValues: string[];
  buttonValues: WhatsAppButtonValue[];
}

/** {{1}}, {{2}}, … replaced by the typed value (or a faint placeholder); {name} always shows as "Ayesha". */
const renderBody = (text: string, bodyValues: string[]): string => {
  let out = text || '';
  bodyValues.forEach((value, i) => {
    const token = `{{${i + 1}}}`;
    out = out.split(token).join(value && value.trim() ? value : token);
  });
  out = out.split('{name}').join('Ayesha');
  return out;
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
}) => {
  if (!template) {
    return (
      <div className="flex items-center justify-center h-48 text-xs text-allura-muted font-sans border border-dashed border-allura-border rounded-2xl">
        Pick a template to see the preview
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
              <img src={headerMediaUrl} alt="Header" className="w-full h-36 object-cover" />
            ) : (
              <div className="w-full h-36 bg-stone-100 flex items-center justify-center text-stone-400">
                <ImageIcon size={28} />
              </div>
            )
          )}
          <div className="p-3 space-y-1.5">
            {headerFormat === 'TEXT' && (
              <p className="text-sm font-bold text-stone-900">
                {(template.header?.variableCount ?? 0) > 0 ? (headerText || '{{1}}') : (template.header?.text || '')}
              </p>
            )}
            <p className="text-sm text-stone-800 whitespace-pre-line leading-snug">
              {renderBody(template.body.text, bodyValues)}
            </p>
            {template.footer && (
              <p className="text-[11px] text-stone-400">{template.footer}</p>
            )}
            <p className="text-[10px] text-stone-400 text-right">12:00 pm</p>
          </div>
        </div>
        {!!template.buttons?.length && (
          <div className="mt-1.5 bg-white rounded-xl shadow-sm divide-y divide-stone-100 overflow-hidden">
            {template.buttons.map(button => (
              <div
                key={button.index}
                className="px-3 py-2 text-center text-[13px] font-medium text-blue-600"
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
