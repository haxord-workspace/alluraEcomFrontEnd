import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { StatusBadge } from '../../common/StatusBadge';
import { AdminPagination } from '../AdminPagination';
import { getWhatsAppRecipients, whatsappCampaignErrorMessage } from '../../../service/whatsappCampaigns';
import type { WhatsAppRecipient } from '../../../types/whatsappCampaign';

interface RecipientsTableProps {
  campaignId: string;
  /** Bumped by the parent (e.g. on each poll) to force a refetch of the active tab. */
  refreshKey?: number;
}

const TABS: { key: 'All' | 'DELIVERED' | 'READ' | 'FAILED'; label: string }[] = [
  { key: 'All', label: 'All' },
  { key: 'DELIVERED', label: 'Delivered' },
  { key: 'READ', label: 'Read' },
  { key: 'FAILED', label: 'Failed' },
];

const PAGE_SIZE = 50;

const META_131049 = 'Meta limited offers to this customer (too many recent marketing messages)';

const reasonFor = (recipient: WhatsAppRecipient): string => {
  if (String(recipient.errorCode) === '131049') return META_131049;
  return recipient.reason || '—';
};

const formatTime = (value?: string) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
};

/** Paginated recipient list with All/Delivered/Read/Failed tabs; cards on mobile, a table from sm up. */
export const RecipientsTable: React.FC<RecipientsTableProps> = ({ campaignId, refreshKey }) => {
  const [tab, setTab] = useState<typeof TABS[number]['key']>('All');
  const [page, setPage] = useState(1);
  const [recipients, setRecipients] = useState<WhatsAppRecipient[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [tab]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    getWhatsAppRecipients(campaignId, { page, limit: PAGE_SIZE, status: tab === 'All' ? undefined : tab })
      .then(result => {
        if (cancelled) return;
        setRecipients(result.recipients);
        setTotal(result.meta.total);
      })
      .catch(err => {
        if (cancelled) return;
        setError(whatsappCampaignErrorMessage(err, 'Could not load recipients'));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [campaignId, tab, page, refreshKey]);

  return (
    <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
      <div className="flex gap-1 p-2 border-b border-stone-200 overflow-x-auto">
        {TABS.map(t => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`px-3 py-2 min-h-[44px] text-xs font-sans font-semibold rounded-lg whitespace-nowrap ${
              tab === t.key ? 'bg-stone-900 text-white' : 'text-stone-500 hover:bg-stone-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-stone-500">
          <Loader2 size={20} className="animate-spin mx-auto mb-2" />
          <p className="text-xs font-sans">Loading recipients…</p>
        </div>
      ) : error ? (
        <p className="p-10 text-center text-xs font-sans text-rose-600">{error}</p>
      ) : recipients.length === 0 ? (
        <p className="p-10 text-center text-xs font-sans text-stone-500">No recipients in this tab yet.</p>
      ) : (
        <>
          {/* Mobile: cards */}
          <div className="sm:hidden divide-y divide-stone-100">
            {recipients.map(r => (
              <div key={r.id} className="p-4 space-y-1">
                <div className="flex items-center justify-between">
                  <p className="font-sans text-sm font-medium text-stone-900 truncate">{r.name}</p>
                  <StatusBadge status={r.status} size="sm" />
                </div>
                <p className="font-mono text-[11px] text-stone-400">{r.phone}</p>
                <p className="text-[11px] text-stone-500">{formatTime(r.time)}</p>
                {r.status === 'FAILED' && <p className="text-[11px] text-rose-600">{reasonFor(r)}</p>}
              </div>
            ))}
          </div>

          {/* Desktop: table */}
          <table className="hidden sm:table w-full text-left text-xs font-sans border-collapse">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[10px]">
                <th className="p-3">Name</th>
                <th className="p-3">Phone</th>
                <th className="p-3">Status</th>
                <th className="p-3">Time</th>
                <th className="p-3">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {recipients.map(r => (
                <tr key={r.id}>
                  <td className="p-3 text-stone-900">{r.name}</td>
                  <td className="p-3 font-mono text-stone-500">{r.phone}</td>
                  <td className="p-3"><StatusBadge status={r.status} size="sm" /></td>
                  <td className="p-3 text-stone-500">{formatTime(r.time)}</td>
                  <td className="p-3 text-stone-500">{r.status === 'FAILED' ? reasonFor(r) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <AdminPagination currentPage={page} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} />
    </div>
  );
};
