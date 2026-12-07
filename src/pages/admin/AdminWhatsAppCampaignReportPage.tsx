import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Loader2, Edit3, X, Trash2, Send, FlaskConical } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { useShop } from '../../context/ShopContext';
import { useConfirm } from '../../context/ConfirmContext';
import { StatCards } from '../../components/admin/whatsapp/StatCards';
import { CampaignStatusBadge } from '../../components/admin/whatsapp/CampaignStatusBadge';
import { RecipientsTable } from '../../components/admin/whatsapp/RecipientsTable';
import { TestSendDialog } from '../../components/admin/whatsapp/TestSendDialog';
import { SendDialog } from '../../components/admin/whatsapp/SendDialog';
import {
  getWhatsAppCampaign,
  cancelWhatsAppCampaign,
  deleteWhatsAppCampaign,
  whatsappCampaignErrorMessage,
  isNotDeployed,
} from '../../service/whatsappCampaigns';
import type { WhatsAppCampaign } from '../../types/whatsappCampaign';

const POLL_MS = 10000;
const POLLING_STATUSES = new Set(['SCHEDULED', 'SENDING']);

const formatDateTime = (value?: string | null) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
};

const pct = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 100) : 0);

export const AdminWhatsAppCampaignReportPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { hasPermission } = useAdmin();
  const { showToast } = useShop();
  const confirm = useConfirm();

  const [campaign, setCampaign] = useState<WhatsAppCampaign | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notDeployed, setNotDeployed] = useState(false);
  const [recipientsRefreshKey, setRecipientsRefreshKey] = useState(0);
  const [testOpen, setTestOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const canAct = hasPermission('push_email_alerts', 'create');
  const pollRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const fetchCampaign = useCallback(async () => {
    if (!id) return;
    try {
      const c = await getWhatsAppCampaign(id);
      setCampaign(c);
      setError(null);
    } catch (err) {
      if (isNotDeployed(err)) setNotDeployed(true);
      else setError(whatsappCampaignErrorMessage(err, 'Could not load this campaign'));
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchCampaign();
  }, [fetchCampaign]);

  useEffect(() => {
    if (!campaign || !POLLING_STATUSES.has(campaign.status)) {
      if (pollRef.current) clearInterval(pollRef.current);
      return;
    }
    pollRef.current = setInterval(() => {
      fetchCampaign();
      setRecipientsRefreshKey(k => k + 1);
    }, POLL_MS);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [campaign?.status, fetchCampaign]);

  const handleCancel = async () => {
    if (!campaign) return;
    const ok = await confirm({
      title: 'Cancel campaign?',
      message: "Stop this campaign? Customers who haven't received it won't get it.",
      confirmLabel: 'Stop campaign',
      isDestructive: true,
    });
    if (!ok) return;
    setIsBusy(true);
    try {
      const updated = await cancelWhatsAppCampaign(campaign.id);
      setCampaign(updated);
      showToast('Campaign cancelled', 'info');
    } catch (err) {
      showToast(whatsappCampaignErrorMessage(err, 'Could not cancel this campaign'), 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!campaign) return;
    const ok = await confirm({
      title: 'Delete campaign?',
      message: `Permanently delete "${campaign.name}"? This can't be undone.`,
      confirmLabel: 'Delete',
      isDestructive: true,
    });
    if (!ok) return;
    setIsBusy(true);
    try {
      await deleteWhatsAppCampaign(campaign.id);
      showToast('Campaign deleted', 'info');
      navigate('/admin/whatsapp-campaigns');
    } catch (err) {
      showToast(whatsappCampaignErrorMessage(err, 'Could not delete this campaign'), 'error');
      setIsBusy(false);
    }
  };

  if (notDeployed) {
    return (
      <div className="p-12 text-center">
        <p className="text-sm font-sans text-stone-600 font-semibold">WhatsApp Campaigns isn't live yet</p>
        <p className="text-xs font-sans text-stone-400 mt-1">The backend for this module hasn't been deployed here. Check back soon.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="p-12 text-center">
        <Loader2 size={24} className="animate-spin mx-auto mb-3 text-stone-400" />
        <p className="text-xs font-sans text-stone-500">Loading…</p>
      </div>
    );
  }

  if (error || !campaign) {
    return <p className="p-12 text-center text-xs font-sans text-rose-600">{error || 'Campaign not found'}</p>;
  }

  const { stats } = campaign;
  const pending = stats.pending ?? Math.max(0, stats.total - stats.sent - stats.failed);
  const progress = pct(stats.total - pending, stats.total);
  const deliveredRate = pct(stats.delivered, stats.sent);
  const readRate = pct(stats.read, stats.delivered);

  const canCancel = canAct && (campaign.status === 'SCHEDULED' || campaign.status === 'SENDING');
  const canDelete = canAct && ['DRAFT', 'CANCELLED', 'FAILED'].includes(campaign.status);
  const canEdit = canAct && campaign.status === 'DRAFT';
  const canTestOrSend = canAct && campaign.status === 'DRAFT';

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl text-[#561C08]">{campaign.name}</h1>
          <div className="mt-1.5"><CampaignStatusBadge campaign={campaign} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <button
              onClick={() => navigate(`/admin/whatsapp-campaigns/${campaign.id}/edit`)}
              className="px-3 py-2.5 min-h-[44px] flex items-center gap-1.5 text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50"
            >
              <Edit3 size={13} /> Edit
            </button>
          )}
          {canTestOrSend && (
            <button
              onClick={() => setTestOpen(true)}
              className="px-3 py-2.5 min-h-[44px] flex items-center gap-1.5 text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50"
            >
              <FlaskConical size={13} /> Test
            </button>
          )}
          {canTestOrSend && (
            <button
              onClick={() => setSendOpen(true)}
              className="px-4 py-2.5 min-h-[44px] flex items-center gap-1.5 bg-[#561C08] hover:bg-[#561C08]/90 text-white rounded-xl text-xs font-sans font-bold uppercase tracking-wider"
            >
              <Send size={13} /> Send
            </button>
          )}
          {canCancel && (
            <button
              onClick={handleCancel}
              disabled={isBusy}
              className="px-3 py-2.5 min-h-[44px] flex items-center gap-1.5 text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              <X size={13} /> Cancel
            </button>
          )}
          {canDelete && (
            <button
              onClick={handleDelete}
              disabled={isBusy}
              className="px-3 py-2.5 min-h-[44px] flex items-center gap-1.5 text-xs font-sans font-semibold border border-rose-200 rounded-xl text-rose-700 hover:bg-rose-50 disabled:opacity-50"
            >
              <Trash2 size={13} /> Delete
            </button>
          )}
        </div>
      </div>

      {campaign.status === 'SCHEDULED' && (
        <div className="px-4 py-3 bg-blue-50 border border-blue-200 rounded-xl text-blue-900 text-xs font-sans">
          Scheduled for {formatDateTime(campaign.scheduledAt)}
        </div>
      )}
      {campaign.pausedUntil && (
        <div className="px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs font-sans">
          Paused: daily WhatsApp limit reached. Continues automatically at {formatDateTime(campaign.pausedUntil)}.
        </div>
      )}
      {campaign.status === 'FAILED' && campaign.lastError && (
        <div className="px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 text-xs font-sans">
          {campaign.lastError}
        </div>
      )}

      <StatCards stats={stats} />

      <div className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs space-y-2">
        <div className="flex items-center justify-between text-xs font-sans text-stone-500">
          <span>Progress</span>
          <span>{progress}%</span>
        </div>
        <div className="h-2 bg-stone-100 rounded-full overflow-hidden">
          <div className="h-full bg-[#561C08] rounded-full transition-all" style={{ width: `${progress}%` }} />
        </div>
        <div className="flex gap-6 text-xs font-sans text-stone-500 pt-1">
          <span>Delivered: <strong className="text-stone-800">{deliveredRate}%</strong></span>
          <span>Read: <strong className="text-stone-800">{readRate}%</strong></span>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_320px] gap-5">
        <RecipientsTable campaignId={campaign.id} refreshKey={recipientsRefreshKey} />

        <div className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs">
          <label className="block text-[10px] uppercase font-bold text-stone-500 mb-3">Message preview</label>
          {campaign.preview ? (
            <div className="max-w-[280px] mx-auto bg-[#E5DDD5] rounded-2xl p-3">
              <div className="bg-white rounded-xl rounded-tl-sm shadow-sm p-3 space-y-1.5">
                {campaign.preview.header && (
                  campaign.preview.header.startsWith('http')
                    ? <img src={campaign.preview.header} alt="Header" className="w-full h-28 object-cover rounded-lg -m-3 mb-1.5" style={{ width: 'calc(100% + 1.5rem)' }} />
                    : <p className="text-sm font-bold text-stone-900">{campaign.preview.header}</p>
                )}
                <p className="text-sm text-stone-800 whitespace-pre-line leading-snug">{campaign.preview.body}</p>
                {campaign.preview.footer && <p className="text-[11px] text-stone-400">{campaign.preview.footer}</p>}
              </div>
            </div>
          ) : (
            <p className="text-xs text-stone-400 font-sans">No preview available.</p>
          )}
        </div>
      </div>

      <TestSendDialog
        open={testOpen}
        onClose={() => setTestOpen(false)}
        campaignId={campaign.id}
        onSuccess={msg => showToast(msg, 'success')}
      />
      <SendDialog
        open={sendOpen}
        onClose={() => setSendOpen(false)}
        campaign={campaign}
        willReceive={campaign.stats.total}
        onSent={c => setCampaign(c)}
      />
    </div>
  );
};
