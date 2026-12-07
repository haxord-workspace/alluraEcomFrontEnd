import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, RefreshCw, MessageCircleOff } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { AdminPagination } from '../../components/admin/AdminPagination';
import { CampaignStatusBadge } from '../../components/admin/whatsapp/CampaignStatusBadge';
import { WhatsAppStatusBar, isWhatsAppBlocked } from '../../components/admin/whatsapp/WhatsAppStatusBar';
import {
  getWhatsAppStatus,
  getWhatsAppCampaigns,
  whatsappCampaignErrorMessage,
  isNotDeployed,
} from '../../service/whatsappCampaigns';
import type { WhatsAppCampaign, WhatsAppCampaignStatus, WhatsAppMarketingStatus } from '../../types/whatsappCampaign';

const PAGE_SIZE = 20;

const STATUS_FILTERS: ('All' | WhatsAppCampaignStatus)[] = [
  'All', 'DRAFT', 'SCHEDULED', 'SENDING', 'COMPLETED', 'CANCELLED', 'FAILED',
];

export const AdminWhatsAppCampaignsPage: React.FC = () => {
  const navigate = useNavigate();
  const { hasPermission } = useAdmin();
  const canCreate = hasPermission('push_email_alerts', 'create');

  const [status, setStatus] = useState<WhatsAppMarketingStatus | null>(null);
  const [isStatusLoading, setIsStatusLoading] = useState(true);

  const [campaigns, setCampaigns] = useState<WhatsAppCampaign[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<'All' | WhatsAppCampaignStatus>('All');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notDeployed, setNotDeployed] = useState(false);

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

  const sendDisabled = isWhatsAppBlocked(status);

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

      <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-stone-200">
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
          ) : campaigns.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-xs font-sans text-stone-500">No campaigns found.</p>
            </div>
          ) : (
            <>
              {/* Mobile: cards */}
              <div className="sm:hidden divide-y divide-stone-100">
                {campaigns.map(c => (
                  <button
                    key={c.id}
                    onClick={() => navigate(`/admin/whatsapp-campaigns/${c.id}`)}
                    className="w-full text-left p-4 space-y-2 hover:bg-stone-50"
                  >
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
                    <p className="text-[10px] text-stone-400">{c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN') : '—'}</p>
                  </button>
                ))}
              </div>

              {/* Desktop: table */}
              <table className="hidden sm:table w-full min-w-[820px] text-left text-xs font-sans border-collapse">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[10px]">
                    <th className="p-4">Name</th>
                    <th className="p-4">Template</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Audience</th>
                    <th className="p-4">Sent</th>
                    <th className="p-4">Delivered</th>
                    <th className="p-4">Read</th>
                    <th className="p-4">Failed</th>
                    <th className="p-4">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {campaigns.map(c => (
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
                      <td className="p-4 text-stone-500">{c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN') : '—'}</td>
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
