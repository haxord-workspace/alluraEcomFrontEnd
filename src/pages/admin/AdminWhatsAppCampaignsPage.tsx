import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, RefreshCw, MessageCircleOff, MoreVertical, Eye, Pencil, Copy, Trash2, ArrowUp, ArrowDown, Search } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { useShop } from '../../context/ShopContext';
import { useConfirm } from '../../context/ConfirmContext';
import { AdminPagination } from '../../components/admin/AdminPagination';
import { CampaignStatusBadge } from '../../components/admin/whatsapp/CampaignStatusBadge';
import { WhatsAppStatusBar, isWhatsAppBlocked } from '../../components/admin/whatsapp/WhatsAppStatusBar';
import {
  getWhatsAppStatus,
  getWhatsAppCampaigns,
  duplicateWhatsAppCampaign,
  deleteWhatsAppCampaign,
  whatsappCampaignErrorMessage,
  whatsappCampaignDisplayMessage,
  isCampaignStateConflict,
  isNotDeployed,
} from '../../service/whatsappCampaigns';
import type { WhatsAppCampaign, WhatsAppCampaignStatus, WhatsAppMarketingStatus } from '../../types/whatsappCampaign';

const PAGE_SIZE = 20;

const STATUS_FILTERS: ('All' | WhatsAppCampaignStatus)[] = [
  'All', 'DRAFT', 'SCHEDULED', 'SENDING', 'COMPLETED', 'CANCELLED', 'FAILED',
];

type SortKey = 'name' | 'status' | 'total' | 'sent' | 'failed' | 'createdAt';
type SortDir = 'asc' | 'desc';

/** "in 2 hours" / "2 hours ago" — works both for a future scheduledAt and a past createdAt. */
const relativeTime = (iso?: string | null): string => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
  const future = diffSec > 0;
  const abs = Math.abs(diffSec);
  const unit = (n: number, label: string) => `${n} ${label}${n === 1 ? '' : 's'}`;
  let text: string;
  if (abs < 60) text = 'just now';
  else if (abs < 3600) text = unit(Math.round(abs / 60), 'min');
  else if (abs < 86400) text = unit(Math.round(abs / 3600), 'hour');
  else text = unit(Math.round(abs / 86400), 'day');
  if (text === 'just now') return text;
  return future ? `in ${text}` : `${text} ago`;
};

export const AdminWhatsAppCampaignsPage: React.FC = () => {
  const navigate = useNavigate();
  const { hasPermission } = useAdmin();
  const { showToast } = useShop();
  const confirm = useConfirm();
  const canCreate = hasPermission('push_email_alerts', 'create');

  const [status, setStatus] = useState<WhatsAppMarketingStatus | null>(null);
  const [isStatusLoading, setIsStatusLoading] = useState(true);

  const [campaigns, setCampaigns] = useState<WhatsAppCampaign[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<'All' | WhatsAppCampaignStatus>('All');
  const [templateFilter, setTemplateFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('createdAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notDeployed, setNotDeployed] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    getWhatsAppStatus()
      .then(setStatus)
      .catch(err => {
        if (!isNotDeployed(err)) console.warn('Failed to load WhatsApp status:', err);
      })
      .finally(() => setIsStatusLoading(false));
  }, []);

  const fetchCampaigns = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setNotDeployed(false);
    try {
      const result = await getWhatsAppCampaigns({
        page,
        limit: PAGE_SIZE,
        status: statusFilter === 'All' ? undefined : statusFilter,
      });
      setCampaigns(result.campaigns);
      setTotal(result.meta.total);
    } catch (err) {
      if (isNotDeployed(err)) {
        setNotDeployed(true);
      } else {
        setError(whatsappCampaignErrorMessage(err, 'Failed to load campaigns'));
      }
    } finally {
      setIsLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    fetchCampaigns();
  }, [fetchCampaigns]);

  useEffect(() => {
    const closeMenu = () => setOpenMenuId(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  const sendDisabled = isWhatsAppBlocked(status);

  const templateNames = useMemo(
    () => Array.from(new Set(campaigns.map(c => c.templateName).filter(Boolean))).sort(),
    [campaigns]
  );

  const visibleCampaigns = useMemo(() => {
    let list = campaigns;
    if (templateFilter !== 'All') list = list.filter(c => c.templateName === templateFilter);
    const q = search.trim().toLowerCase();
    if (q) list = list.filter(c => c.name.toLowerCase().includes(q) || c.templateName.toLowerCase().includes(q));
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortKey) {
        case 'name': return a.name.localeCompare(b.name) * dir;
        case 'status': return a.status.localeCompare(b.status) * dir;
        case 'total': return (a.stats.total - b.stats.total) * dir;
        case 'sent': return (a.stats.sent - b.stats.sent) * dir;
        case 'failed': return (a.stats.failed - b.stats.failed) * dir;
        case 'createdAt':
        default:
          return ((new Date(a.createdAt || 0).getTime()) - (new Date(b.createdAt || 0).getTime())) * dir;
      }
    });
  }, [campaigns, templateFilter, search, sortKey, sortDir]);

  const summary = useMemo(() => {
    const totalCampaigns = campaigns.length;
    const sent = campaigns.reduce((sum, c) => sum + c.stats.sent, 0);
    const delivered = campaigns.reduce((sum, c) => sum + c.stats.delivered, 0);
    const failed = campaigns.reduce((sum, c) => sum + c.stats.failed, 0);
    const scheduled = campaigns.filter(c => c.status === 'SCHEDULED').length;
    return { totalCampaigns, sent, delivered, failed, scheduled };
  }, [campaigns]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir(key === 'name' || key === 'status' ? 'asc' : 'desc'); }
  };

  const SortHeader: React.FC<{ label: string; sortKeyValue: SortKey }> = ({ label, sortKeyValue }) => (
    <button
      type="button"
      onClick={() => toggleSort(sortKeyValue)}
      className="flex items-center gap-1 hover:text-stone-800"
    >
      {label}
      {sortKey === sortKeyValue && (sortDir === 'asc' ? <ArrowUp size={10} /> : <ArrowDown size={10} />)}
    </button>
  );

  const handleDuplicate = async (c: WhatsAppCampaign) => {
    setOpenMenuId(null);
    setBusyId(c.id);
    try {
      const copy = await duplicateWhatsAppCampaign(c);
      showToast('Campaign duplicated as a new draft', 'success');
      navigate(`/admin/whatsapp-campaigns/${copy.id}/edit`);
    } catch (err) {
      showToast(whatsappCampaignDisplayMessage(err, 'Could not duplicate this campaign'), 'error');
      if (isCampaignStateConflict(err)) fetchCampaigns();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (c: WhatsAppCampaign) => {
    setOpenMenuId(null);
    const ok = await confirm({
      title: 'Delete campaign',
      message: `Delete "${c.name}"? This can't be undone.`,
      confirmLabel: 'Delete',
      isDestructive: true,
    });
    if (!ok) return;
    setBusyId(c.id);
    try {
      await deleteWhatsAppCampaign(c.id);
      showToast('Campaign deleted', 'success');
      fetchCampaigns();
    } catch (err) {
      showToast(whatsappCampaignDisplayMessage(err, 'Could not delete this campaign'), 'error');
      if (isCampaignStateConflict(err)) fetchCampaigns();
    } finally {
      setBusyId(null);
    }
  };

  const RowActionsMenu: React.FC<{ c: WhatsAppCampaign }> = ({ c }) => (
    <div className="relative" onClick={e => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpenMenuId(openMenuId === c.id ? null : c.id)}
        disabled={busyId === c.id}
        aria-label="Row actions"
        className="w-9 h-9 flex items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700 disabled:opacity-50"
      >
        <MoreVertical size={15} />
      </button>
      {openMenuId === c.id && (
        <div className="absolute right-0 z-20 mt-1 w-44 bg-white border border-stone-200 rounded-xl shadow-lg py-1 text-xs font-sans">
          <button
            type="button"
            onClick={() => navigate(`/admin/whatsapp-campaigns/${c.id}`)}
            className="w-full flex items-center gap-2 px-3 py-2 hover:bg-stone-50 text-stone-700"
          >
            <Eye size={13} /> View
          </button>
          {c.status === 'DRAFT' && canCreate && (
            <button
              type="button"
              onClick={() => navigate(`/admin/whatsapp-campaigns/${c.id}/edit`)}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-stone-50 text-stone-700"
            >
              <Pencil size={13} /> Edit
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => handleDuplicate(c)}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-stone-50 text-stone-700"
            >
              <Copy size={13} /> Duplicate
            </button>
          )}
          {c.status === 'DRAFT' && canCreate && (
            <button
              type="button"
              onClick={() => handleDelete(c)}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-rose-50 text-rose-700"
            >
              <Trash2 size={13} /> Delete
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl text-[#561C08]">WhatsApp Campaigns</h1>
          <p className="text-xs font-sans text-stone-500">Broadcast marketing templates to opted-in customers on WhatsApp.</p>
        </div>
        {canCreate && (
          <button
            onClick={() => navigate('/admin/whatsapp-campaigns/new')}
            disabled={sendDisabled}
            className="px-4 py-2.5 min-h-[44px] bg-[#561C08] hover:bg-[#561C08]/90 text-white rounded-xl text-xs font-sans font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            <Plus size={14} />
            <span>New campaign</span>
          </button>
        )}
      </div>

      <WhatsAppStatusBar status={status} isLoading={isStatusLoading} />

      {!notDeployed && !isLoading && !error && campaigns.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Campaigns', value: summary.totalCampaigns },
            { label: 'Scheduled', value: summary.scheduled },
            { label: 'Sent', value: summary.sent },
            { label: 'Delivered', value: summary.delivered },
            { label: 'Failed', value: summary.failed, accent: summary.failed > 0 },
          ].map(card => (
            <div key={card.label} className="bg-white border border-stone-200 rounded-xl p-3.5 shadow-xs">
              <p className="text-[10px] uppercase font-bold text-stone-400">{card.label}</p>
              <p className={`text-xl font-serif mt-0.5 ${card.accent ? 'text-rose-700' : 'text-stone-900'}`}>{card.value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-stone-200 flex flex-col sm:flex-row gap-2.5 sm:items-center">
          <div className="relative flex-1 min-w-0">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by name or template…"
              style={{ fontSize: 16 }}
              className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-sans focus:outline-none focus:border-stone-800"
            />
          </div>
          <select
            value={statusFilter}
            onChange={e => {
              setStatusFilter(e.target.value as 'All' | WhatsAppCampaignStatus);
              setPage(1);
            }}
            style={{ fontSize: 16 }}
            className="min-h-[44px] px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-sans focus:outline-none focus:border-stone-800"
          >
            {STATUS_FILTERS.map(s => (
              <option key={s} value={s}>{s === 'All' ? 'All statuses' : s}</option>
            ))}
          </select>
          {templateNames.length > 0 && (
            <select
              value={templateFilter}
              onChange={e => setTemplateFilter(e.target.value)}
              style={{ fontSize: 16 }}
              className="min-h-[44px] px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-sans focus:outline-none focus:border-stone-800"
            >
              <option value="All">All templates</option>
              {templateNames.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
        </div>

        <div className="overflow-x-auto">
          {notDeployed ? (
            <div className="p-12 text-center">
              <MessageCircleOff size={28} className="mx-auto mb-3 text-stone-300" />
              <p className="text-sm font-sans text-stone-600 font-semibold">WhatsApp Campaigns isn't live yet</p>
              <p className="text-xs font-sans text-stone-400 mt-1">The backend for this module hasn't been deployed here. Check back soon.</p>
            </div>
          ) : isLoading ? (
            <div className="p-12 text-center">
              <div className="w-6 h-6 border-2 border-stone-900 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-xs font-sans text-stone-500">Loading campaigns…</p>
            </div>
          ) : error ? (
            <div className="p-12 text-center">
              <p className="text-xs font-sans text-rose-600 font-semibold">{error}</p>
              <button
                onClick={fetchCampaigns}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-sans text-stone-500 hover:text-stone-900 underline"
              >
                <RefreshCw size={12} /> Try again
              </button>
            </div>
          ) : visibleCampaigns.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-xs font-sans text-stone-500">No campaigns found.</p>
            </div>
          ) : (
            <>
              {/* Mobile: cards */}
              <div className="sm:hidden divide-y divide-stone-100">
                {visibleCampaigns.map(c => (
                  <div key={c.id} className="p-4 space-y-2 hover:bg-stone-50">
                    <button onClick={() => navigate(`/admin/whatsapp-campaigns/${c.id}`)} className="w-full text-left space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-serif text-sm font-medium text-stone-900 truncate">{c.name}</p>
                        <CampaignStatusBadge campaign={c} />
                      </div>
                      <p className="text-[10px] font-mono text-stone-400">{c.templateName}</p>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div><p className="text-[10px] text-stone-400">Audience</p><p className="text-xs font-bold text-stone-800">{c.stats.total}</p></div>
                        <div><p className="text-[10px] text-stone-400">Sent</p><p className="text-xs font-bold text-stone-800">{c.stats.sent}</p></div>
                        <div><p className="text-[10px] text-stone-400">Failed</p><p className="text-xs font-bold text-rose-700">{c.stats.failed}</p></div>
                      </div>
                      <p className="text-[10px] text-stone-400">
                        {c.status === 'SCHEDULED' && c.scheduledAt ? `Scheduled ${relativeTime(c.scheduledAt)}` : c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN') : '—'}
                      </p>
                    </button>
                    <div className="flex justify-end">
                      <RowActionsMenu c={c} />
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop: table */}
              <table className="hidden sm:table w-full min-w-[900px] text-left text-xs font-sans border-collapse">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[10px]">
                    <th className="p-4"><SortHeader label="Name" sortKeyValue="name" /></th>
                    <th className="p-4">Template</th>
                    <th className="p-4"><SortHeader label="Status" sortKeyValue="status" /></th>
                    <th className="p-4"><SortHeader label="Audience" sortKeyValue="total" /></th>
                    <th className="p-4"><SortHeader label="Sent" sortKeyValue="sent" /></th>
                    <th className="p-4">Delivered</th>
                    <th className="p-4">Read</th>
                    <th className="p-4"><SortHeader label="Failed" sortKeyValue="failed" /></th>
                    <th className="p-4"><SortHeader label="Created" sortKeyValue="createdAt" /></th>
                    <th className="p-4 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {visibleCampaigns.map(c => (
                    <tr
                      key={c.id}
                      onClick={() => navigate(`/admin/whatsapp-campaigns/${c.id}`)}
                      className="hover:bg-stone-50/70 cursor-pointer transition-colors"
                    >
                      <td className="p-4 font-serif text-stone-900">{c.name}</td>
                      <td className="p-4 font-mono text-[11px] text-stone-500">{c.templateName}</td>
                      <td className="p-4"><CampaignStatusBadge campaign={c} /></td>
                      <td className="p-4 font-bold text-stone-800">{c.stats.total}</td>
                      <td className="p-4">{c.stats.sent}</td>
                      <td className="p-4">{c.stats.delivered}</td>
                      <td className="p-4">{c.stats.read}</td>
                      <td className="p-4 text-rose-700">{c.stats.failed}</td>
                      <td className="p-4 text-stone-500">
                        {c.status === 'SCHEDULED' && c.scheduledAt ? relativeTime(c.scheduledAt) : c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN') : '—'}
                      </td>
                      <td className="p-2"><RowActionsMenu c={c} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>

        {!notDeployed && !isLoading && !error && (
          <AdminPagination currentPage={page} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} />
        )}
      </div>
    </div>
  );
};
