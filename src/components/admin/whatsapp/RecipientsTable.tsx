import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, Copy, Check, ChevronDown, ChevronUp } from 'lucide-react';
import { StatusBadge } from '../../common/StatusBadge';
import { AdminPagination } from '../AdminPagination';
import { getWhatsAppRecipients, whatsappCampaignErrorMessage } from '../../../service/whatsappCampaigns';
import type { WhatsAppRecipient } from '../../../types/whatsappCampaign';

interface RecipientsTableProps {
  campaignId: string;
  /** Bumped by the parent (e.g. on each poll) to force a refetch of the active tab. */
  refreshKey?: number;
}

const TABS: { key: 'All' | 'DELIVERED' | 'READ' | 'FAILED' | 'SKIPPED' | 'CANCELLED'; label: string }[] = [
  { key: 'All', label: 'All' },
  { key: 'DELIVERED', label: 'Delivered' },
  { key: 'READ', label: 'Read' },
  { key: 'FAILED', label: 'Failed' },
  { key: 'SKIPPED', label: 'Skipped' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

const PAGE_SIZE = 50;

/** Known Meta error codes mapped to a friendly, non-alarming explanation. */
const ERROR_CODE_MESSAGES: Record<string, string> = {
  '131049': 'Meta held this back (too many offers recently).',
  '131026': "This customer's number can't receive WhatsApp messages right now.",
  '131047': 'More than 24 hours passed since this customer last replied, so a template message was required (already sent as one).',
  '132000': "This template wasn't approved for this customer's language.",
  '470': 'This customer has not opted in to receive marketing messages in the last 24h re-engagement window.',
};

const reasonFor = (recipient: WhatsAppRecipient): string => {
  const code = recipient.errorCode != null ? String(recipient.errorCode) : '';
  if (code && ERROR_CODE_MESSAGES[code]) return `WhatsApp couldn't deliver this message. ${ERROR_CODE_MESSAGES[code]}`;
  if (recipient.reason) return `WhatsApp couldn't deliver this message. ${recipient.reason}`;
  return code ? "WhatsApp couldn't deliver this message." : '—';
};

/** Masks all but the country code and last 2 digits, for display only — copy still uses the real number. */
const maskPhone = (phone: string): string => {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 6) return phone;
  const prefixLen = phone.startsWith('+') ? 3 : 2;
  const visiblePrefix = phone.slice(0, prefixLen);
  const visibleSuffix = phone.slice(-2);
  const maskedLen = Math.max(phone.length - prefixLen - 2, 4);
  return `${visiblePrefix}${'•'.repeat(maskedLen)}${visibleSuffix}`;
};

const formatTime = (value?: string) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
};

const CopyButton: React.FC<{ value: string }> = ({ value }) => {
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  return (
    <button
      type="button"
      onClick={async e => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        } catch {
          // Clipboard unavailable — silently no-op.
        }
      }}
      aria-label="Copy phone number"
      title="Copy phone number"
      className="p-1 text-stone-400 hover:text-stone-700 rounded"
    >
      {copied ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
    </button>
  );
};

/** Paginated recipient list with All/Delivered/Read/Failed tabs; cards on mobile, a table from sm up. */
export const RecipientsTable: React.FC<RecipientsTableProps> = ({ campaignId, refreshKey }) => {
  const [tab, setTab] = useState<typeof TABS[number]['key']>('All');
  const [page, setPage] = useState(1);
  const [recipients, setRecipients] = useState<WhatsAppRecipient[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [search, setSearch] = useState('');
  const [reasonsOpen, setReasonsOpen] = useState(true);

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
  }, [campaignId, tab, page, refreshKey, retryCount]);

  // Client-side filter, scoped to the recipients already loaded on this page
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return recipients;
    return recipients.filter(r => (r.name || '').toLowerCase().includes(q) || (r.phone || '').includes(q));
  }, [recipients, search]);

  // Grouped failure reasons, for the "Failed" tab only
  const failureGroups = useMemo(() => {
    if (tab !== 'FAILED') return [];
    const groups = new Map<string, { message: string; count: number }>();
    recipients.forEach(r => {
      const code = r.errorCode != null ? String(r.errorCode) : 'unknown';
      const message = reasonFor(r);
      const existing = groups.get(code);
      if (existing) existing.count += 1;
      else groups.set(code, { message, count: 1 });
    });
    return Array.from(groups.entries())
      .map(([code, v]) => ({ code, ...v }))
      .sort((a, b) => b.count - a.count);
  }, [recipients, tab]);

  return (
    <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
      <div className="flex flex-wrap items-center gap-2 p-2 border-b border-stone-200">
        <div className="flex gap-1 overflow-x-auto">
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
        <div className="relative flex-1 min-w-[160px]">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search name or phone (this page)"
            aria-label="Search recipients on this page"
            style={{ fontSize: 16 }}
            className="w-full min-h-[44px] pl-8 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-stone-800"
          />
        </div>
      </div>

      {tab === 'FAILED' && failureGroups.length > 0 && (
        <div className="border-b border-stone-200 bg-rose-50/40">
          <button
            type="button"
            onClick={() => setReasonsOpen(o => !o)}
            className="w-full flex items-center justify-between px-4 py-2.5 min-h-[44px] text-xs font-sans font-semibold text-rose-900"
          >
            <span>Failure reasons ({failureGroups.length})</span>
            {reasonsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {reasonsOpen && (
            <ul className="px-4 pb-3 space-y-1 text-xs font-sans text-rose-800">
              {failureGroups.map(g => (
                <li key={g.code} className="flex items-start justify-between gap-3">
                  <span className="flex-1">{g.message}</span>
                  <span className="font-mono font-bold shrink-0">{g.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="p-10 text-center text-stone-500">
          <Loader2 size={20} className="animate-spin mx-auto mb-2" />
          <p className="text-xs font-sans">Loading recipients…</p>
        </div>
      ) : error ? (
        <div className="p-10 text-center space-y-2.5">
          <p className="text-xs font-sans text-rose-600">{error}</p>
          <button
            type="button"
            onClick={() => setRetryCount(c => c + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-sans font-semibold border border-stone-300 rounded-lg text-stone-700 hover:bg-stone-50"
          >
            Retry
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <p className="p-10 text-center text-xs font-sans text-stone-500">
          {recipients.length === 0 ? 'No recipients in this tab yet.' : 'No recipients match your search.'}
        </p>
      ) : (
        <>
          {/* Mobile: cards */}
          <div className="md:hidden divide-y divide-stone-100">
            {filtered.map(r => (
              <div key={r.id} className="p-4 space-y-1">
                <div className="flex items-center justify-between">
                  <p className="font-sans text-sm font-medium text-stone-900 truncate">{r.name}</p>
                  <StatusBadge status={r.status} size="sm" />
                </div>
                <div className="flex items-center gap-1">
                  <p className="font-mono text-[11px] text-stone-400">{maskPhone(r.phone)}</p>
                  <CopyButton value={r.phone} />
                </div>
                <p className="text-[11px] text-stone-500">{formatTime(r.time)}</p>
                {r.status === 'FAILED' && <p className="text-[11px] text-rose-600">{reasonFor(r)}</p>}
              </div>
            ))}
          </div>

          {/* Desktop: table */}
          <table className="hidden md:table w-full text-left text-xs font-sans border-collapse">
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
              {filtered.map(r => (
                <tr key={r.id}>
                  <td className="p-3 text-stone-900">{r.name}</td>
                  <td className="p-3 font-mono text-stone-500">
                    <div className="flex items-center gap-1">
                      <span>{maskPhone(r.phone)}</span>
                      <CopyButton value={r.phone} />
                    </div>
                  </td>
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
