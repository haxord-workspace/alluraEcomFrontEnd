import React, { useEffect, useId, useState } from 'react';
// TEMP-DISABLED(exchange-return-refund): only used by the disabled "Returns and damage" row
// import { Link } from 'react-router-dom';
import { Plus, X } from 'lucide-react';
import type { CareIcon } from '../../types';
import { CARE_SYMBOL_BY_CODE, type ProductAccordionData } from '../../utils/productInfo';

interface ProductInfoAccordionProps {
  /** Resets all rows to closed whenever the product changes. */
  productKey: string;
  data: ProductAccordionData;
}

type RowKey = 'details' | 'care' | 'returns' | 'shipping';

export const CareLineIcon: React.FC<{ code: CareIcon; className?: string }> = ({ code, className = '' }) => {
  const entry = CARE_SYMBOL_BY_CODE[code];
  if (!entry) return null;
  const Icon = entry.icon;
  return (
    <Icon
      size={17}
      strokeWidth={1.6}
      className={`text-allura-text shrink-0 ${className}`.trim()}
      aria-hidden="true"
    />
  );
};

export const ProductInfoAccordion: React.FC<ProductInfoAccordionProps> = ({ productKey, data }) => {
  const baseId = useId();
  const [openRows, setOpenRows] = useState<Partial<Record<RowKey, boolean>>>({});

  // Ensure all rows start closed whenever the product changes.
  useEffect(() => {
    setOpenRows({});
  }, [productKey]);

  const toggleRow = (key: RowKey) => {
    setOpenRows(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const hasCareContent = data.care.length > 0 || Boolean(data.careText);

  const rows: { key: RowKey; title: string; content: React.ReactNode }[] = [
    // HIDDEN: Details row disabled for now. Uncomment this block to show it again.
    /*
    {
      key: 'details',
      title: 'Details',
      content: (
        <div className="space-y-3 text-sm leading-[1.6] font-sans text-allura-muted">
          {data.details.length > 0 && (
            <dl className="grid grid-cols-[110px_1fr] sm:grid-cols-[150px_1fr] gap-x-4 gap-y-2">
              {data.details.map((item, idx) => (
                <React.Fragment key={`${item.label}-${idx}`}>
                  <dt className="font-semibold text-allura-text break-words">{item.label}</dt>
                  <dd className="text-allura-muted break-words min-w-0">{item.value}</dd>
                </React.Fragment>
              ))}
            </dl>
          )}
          {data.description && <p className="break-words">{data.description}</p>}
          {data.note && <p className="break-words">{data.note}</p>}
        </div>
      ),
    },
    */
    ...(hasCareContent
      ? [
        {
          key: 'care' as const,
          title: 'Care',
          content: (
            <div className="space-y-3 text-sm leading-[1.6] font-sans text-allura-muted">
              {data.care.length > 0 && (
                <ul className="space-y-2">
                  {data.care.map(item => (
                    <li key={item.code} className="flex items-center gap-3">
                      <CareLineIcon code={item.code} />
                      <span>{item.label}</span>
                    </li>
                  ))}
                </ul>
              )}
              {data.careText && <p className="break-words">{data.careText}</p>}
            </div>
          ),
        },
      ]
      : []),
    // TEMP-DISABLED(exchange-return-refund): exchange/return not offered for now
    /*
    {
      key: 'returns',
      title: 'Returns and damage',
      content: (
        <p className="text-sm leading-[1.6] font-sans text-allura-muted break-words">
          {data.returnsText}
          {data.returnsPolicyUrl && (
            <>
              {' '}
              {data.returnsPolicyUrl.startsWith('/') ? (
                <Link
                  to={data.returnsPolicyUrl}
                  className="underline underline-offset-2 text-allura-text hover:text-allura-darkBrown transition-colors"
                >
                  Read the returns policy
                </Link>
              ) : (
                <a
                  href={data.returnsPolicyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2 text-allura-text hover:text-allura-darkBrown transition-colors"
                >
                  Read the returns policy
                </a>
              )}
              .
            </>
          )}
        </p>
      ),
    },
    */
    {
      key: 'shipping',
      title: 'Shipping & Kerala local delivery',
      content: (
        <ul className="space-y-1.5 text-sm leading-[1.6] font-sans text-allura-muted">
          {data.shippingPoints.map((pt, idx) => (
            <li key={idx} className="break-words">
              • {pt}
            </li>
          ))}
        </ul>
      ),
    },
  ];

  return (
    <div className="pt-2 border-t border-allura-border/60">
      {rows.map(row => {
        const isOpen = !!openRows[row.key];
        const buttonId = `${baseId}-${row.key}-btn`;
        const panelId = `${baseId}-${row.key}-panel`;

        return (
          <div key={row.key} className="border-b border-allura-border/60">
            <button
              id={buttonId}
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => toggleRow(row.key)}
              className="w-full py-4 sm:py-[18px] min-h-[44px] flex items-center justify-between gap-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-allura-goldDark focus-visible:ring-offset-2 rounded-sm"
            >
              <span className="text-[15px] sm:text-base font-sans font-semibold text-allura-text">
                {row.title}
              </span>
              <span className="text-allura-muted shrink-0" aria-hidden="true">
                {isOpen ? <X size={18} strokeWidth={1.75} /> : <Plus size={18} strokeWidth={1.75} />}
              </span>
            </button>

            <div
              id={panelId}
              role="region"
              aria-labelledby={buttonId}
              className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
            >
              <div className="overflow-hidden">
                <div className="pb-5">{row.content}</div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
