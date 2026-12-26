import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Loader2, Edit3, X, Trash2, Send, FlaskConical, RefreshCw, Copy, Check, Download, Files, ChevronDown, ChevronUp,
} from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { useShop } from '../../context/ShopContext';
import { useConfirm } from '../../context/ConfirmContext';
import { StatCards } from '../../components/admin/whatsapp/StatCards';
import { CampaignStatusBadge } from '../../components/admin/whatsapp/CampaignStatusBadge';
import { RecipientsTable } from '../../components/admin/whatsapp/RecipientsTable';
import { TestSendDialog } from '../../components/admin/whatsapp/TestSendDialog';
import { SendDialog } from '../../components/admin/whatsapp/SendDialog';
import { WhatsAppSectionBoundary } from '../../components/admin/whatsapp/WhatsAppErrorBoundary';
import {
  getWhatsAppCampaign,
  cancelWhatsAppCampaign,
  deleteWhatsAppCampaign,
  duplicateWhatsAppCampaign,
  getWhatsAppRecipients,
  whatsappCampaignErrorMessage,
  whatsappCampaignDisplayMessage,
  isCampaignStateConflict,
  whatsappCampaignErrorCode,
  isNotDeployed,
} from '../../service/whatsappCampaigns';
import type { WhatsAppCampaign, WhatsAppRecipient } from '../../types/whatsappCampaign';

const POLL_MS = 10000;
const POLLING_STATUSES = new Set(['SCHEDULED', 'SENDING']);
const EXPORT_PAGE_SIZE = 50;

const formatDateTime = (value?: string | null) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
};

const pct = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 100) : 0);

/** Keeps emoji glyphs crisp on Windows Chrome (which otherwise renders some as an empty box) across every preview text node. */
const EMOJI_SAFE_FONT = 'inherit, "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';

/**
 * Display-only cleanup for the preview: strips variation selectors (U+FE0E/FE0F), the most common
 * cause of an emoji rendering as an empty box when the installed font has no colour glyph for that
 * exact codepoint pairing — the base character usually still renders without it. Never touches the
 * saved campaign text, only what this page shows on screen.
 */
const sanitizeEmojiForPreview = (text: string): string => text.replace(/[︎️]/g, '');

const csvEscape = (value: string): string => {
  const needsQuoting = /[",\n]/.test(value);
  const escaped = value.replace(/"/g, '""');
  return needsQuoting ? `"${escaped}"` : escaped;
};

const recipientToRow = (r: WhatsAppRecipient): string[] => [
  r.name || '',
  r.phone || '',
  r.status || '',
  r.status === 'SENT' || r.status === 'DELIVERED' || r.status === 'READ' ? (r.time || '') : '',
  r.status === 'DELIVERED' || r.status === 'READ' ? (r.time || '') : '',
  r.status === 'READ' ? (r.time || '') : '',
  r.status === 'FAILED' ? (r.time || '') : '',
  r.errorCode != null ? String(r.errorCode) : '',
  r.status === 'FAILED' ? (r.reason || '') : '',
];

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
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(true);

  const [exportState, setExportState] = useState<{ page: number; totalPages: number } | null>(null);
  const exportCancelRef = useRef(false);

  const canAct = hasPermission('push_email_alerts', 'create');
  const pollRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const fetchCampaign = useCallback(async () => {
    if (!id) return;
    try {
      const c = await getWhatsAppCampaign(id);
      setCampaign(c);
      setError(null);
      setLastUpdated(new Date());
    } catch (err) {
      if (isNotDeployed(err)) {
        setNotDeployed(true);
      } else if (whatsappCampaignErrorCode(err) === 'CAMPAIGN_NOT_FOUND') {
        showToast('This campaign no longer exists.', 'error');
        navigate('/admin/whatsapp-campaigns');
      } else {
        setError(whatsappCampaignErrorMessage(err, 'Could not load this campaign'));
      }
    } finally {
      setIsLoading(false);
    }
  }, [id, navigate, showToast]);

  // Re-run the initial load whenever the :id param changes (back/forward between campaigns)
  useEffect(() => {
    setIsLoading(true);
    setCampaign(null);
    setError(null);
    setNotDeployed(false);
    fetchCampaign();
  }, [fetchCampaign]);

  // Pause polling when the tab isn't visible, so a backgrounded tab doesn't keep hammering the API
  const [isTabVisible, setIsTabVisible] = useState(true);
  useEffect(() => {
    const onVisibility = () => setIsTabVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (!campaign || !POLLING_STATUSES.has(campaign.status) || !autoRefresh || !isTabVisible) {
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
  }, [campaign?.status, fetchCampaign, autoRefresh, isTabVisible]);

  const handleManualRefresh = () => {
    fetchCampaign();
    setRecipientsRefreshKey(k => k + 1);
  };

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
      showToast(whatsappCampaignDisplayMessage(err, 'Could not cancel this campaign'), 'error');
      if (isCampaignStateConflict(err)) fetchCampaign();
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
      showToast(whatsappCampaignDisplayMessage(err, 'Could not delete this campaign'), 'error');
      if (isCampaignStateConflict(err)) fetchCampaign();
      setIsBusy(false);
    }
  };

  const handleDuplicate = async () => {
    if (!campaign || !canAct) return;
    setIsBusy(true);
    try {
      const created = await duplicateWhatsAppCampaign(campaign);
      showToast('Opened as a new draft copy', 'success');
      navigate(`/admin/whatsapp-campaigns/${created.id}/edit`);
    } catch (err) {
      showToast(whatsappCampaignDisplayMessage(err, 'Could not duplicate this campaign'), 'error');
      if (isCampaignStateConflict(err)) fetchCampaign();
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopySummary = async () => {
    if (!campaign) return;
    const { stats } = campaign;
    const text = [
      campaign.name,
      `Template: ${campaign.templateName}`,
      `Audience: ${stats.total}`,
      `Sent: ${stats.sent} · Delivered: ${stats.delivered} · Read: ${stats.read} · Failed: ${stats.failed}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 1500);
    } catch {
      showToast('Could not copy to clipboard', 'error');
    }
  };

  const handleExportCsv = async () => {
    if (!campaign) return;
    exportCancelRef.current = false;
    setExportState({ page: 1, totalPages: 1 });
    try {
      const rows: string[][] = [];
      let page = 1;
      let totalPages = 1;
      do {
        if (exportCancelRef.current) break;
        const result = await getWhatsAppRecipients(campaign.id, { page, limit: EXPORT_PAGE_SIZE });
        totalPages = Math.max(1, result.meta.totalPages);
        result.recipients.forEach(r => rows.push(recipientToRow(r)));
        setExportState({ page, totalPages });
        page += 1;
      } while (page <= totalPages && !exportCancelRef.current);

      if (exportCancelRef.current) {
        showToast('Export cancelled', 'info');
        return;
      }

      const header = ['Name', 'Phone', 'Status', 'Sent', 'Delivered', 'Read', 'Failed', 'Error code', 'Error'];
      const csv = [header, ...rows].map(row => row.map(csvEscape).join(',')).join('\r\n');
      const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const datePart = new Date().toISOString().slice(0, 10);
      const slug = campaign.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'campaign';
      a.href = url;
      a.download = `${slug}-${datePart}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Recipients exported', 'success');
    } catch (err) {
      showToast(whatsappCampaignErrorMessage(err, 'Could not export recipients'), 'error');
    } finally {
      setExportState(null);
    }
  };

  if (notDeployed) {
    return (
      <div className="p-12 text-center">
        <p className="text-sm font-sans text-stone-600 font-semibold">WhatsApp Campaigns isn't live yet</p>
        <p className="text-xs font-sans text-stone-400 mt-1">WhatsApp campaigns aren&apos;t available yet. Check back soon.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-5 pb-10" aria-busy="true" aria-label="Loading campaign report">
        <div className="h-8 w-56 bg-stone-100 rounded-xl animate-pulse" />
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[0, 1, 2, 3, 4].map(i => (
            <div key={i} className="h-20 bg-stone-100 rounded-2xl animate-pulse" />
          ))}
        </div>
        <div className="h-44 bg-stone-100 rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (error || !campaign) {
    return (
      <div className="p-12 text-center space-y-3">
        <p className="text-xs font-sans text-rose-600">{error || 'Campaign not found'}</p>
        <button
          onClick={fetchCampaign}
          className="inline-flex items-center gap-1.5 text-xs font-sans text-stone-500 hover:text-stone-900 underline"
        >
          <RefreshCw size={12} /> Try again
        </button>
      </div>
    );
  }

  const { stats } = campaign;
  const pending = stats.pending ?? Math.max(0, stats.total - stats.sent - stats.failed);
  const progress = pct(stats.total - pending, stats.total);
  const deliveredRate = pct(stats.delivered, stats.sent);
  const readRate = pct(stats.read, stats.delivered);

  const funnelSteps = [
    { label: 'Total', value: stats.total, base: stats.total },
    { label: 'Sent', value: stats.sent, base: stats.total },
    { label: 'Delivered', value: stats.delivered, base: stats.total },
    { label: 'Read', value: stats.read, base: stats.total },
  ];

  const campaignSummarySentence = (() => {
    if (campaign.status === 'DRAFT') return 'This campaign hasn\'t been sent yet.';
    if (campaign.status === 'SCHEDULED') return `Scheduled to go out to ${stats.total} customer${stats.total === 1 ? '' : 's'}.`;
    if (campaign.status === 'CANCELLED') return 'This campaign was cancelled before it finished sending.';
    if (stats.total === 0) return 'No customers matched this campaign\'s audience.';
    const who = `Sent to ${stats.total} customer${stats.total === 1 ? '' : 's'}`;
    const parts: string[] = [];
    if (stats.delivered > 0) parts.push(`${stats.delivered} delivered`);
    if (stats.read > 0) parts.push(`${stats.read} read`);
    if (stats.failed > 0) parts.push(`${stats.failed} failed`);
    return parts.length > 0 ? `${who}. ${parts.join(', ')}.` : `${who}.`;
  })();

  const canCancel = canAct && (campaign.status === 'SCHEDULED' || campaign.status === 'SENDING');
  const canDelete = canAct && ['DRAFT', 'CANCELLED', 'FAILED'].includes(campaign.status);
  const canEdit = canAct && campaign.status === 'DRAFT';
  const canTestOrSend = canAct && campaign.status === 'DRAFT';
  const isPolling = POLLING_STATUSES.has(campaign.status);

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
          {canAct && (
            <button
              onClick={handleDuplicate}
              disabled={isBusy}
              className="px-3 py-2.5 min-h-[44px] flex items-center gap-1.5 text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              <Files size={13} /> Edit as new copy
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

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-sans text-stone-500">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleManualRefresh}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-2 hover:text-stone-900"
          >
            <RefreshCw size={13} /> Refresh
          </button>
          {isPolling && (
            <label className="inline-flex items-center gap-1.5 min-h-[44px] cursor-pointer">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={e => setAutoRefresh(e.target.checked)}
                className="w-4 h-4"
              />
              Auto-refresh every 10s
            </label>
          )}
        </div>
        <span aria-live="polite">Updated {lastUpdated ? formatDateTime(lastUpdated.toISOString()) : '—'}</span>
      </div>

      <p className="text-xs font-sans text-stone-600">{campaignSummarySentence}</p>

      <StatCards stats={stats} />

      <div className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div>
          <div className="flex items-center justify-between text-xs font-sans text-stone-500 mb-1">
            <span>Progress</span>
            <span>{progress}%</span>
          </div>
          <div className="h-2 bg-stone-100 rounded-full overflow-hidden">
            <div className="h-full bg-[#561C08] rounded-full transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>

        {/* Delivery funnel: Total -> Sent -> Delivered -> Read, pure CSS bars */}
        <div className="space-y-2.5">
          {funnelSteps.map(step => (
            <div key={step.label} className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 text-xs font-sans">
              <div className="flex items-center justify-between sm:contents">
                <span className="sm:w-16 sm:shrink-0 text-stone-500">{step.label}</span>
                <span className="sm:hidden font-semibold text-stone-800">
                  {step.value} ({pct(step.value, step.base)}%)
                </span>
              </div>
              <div className="flex-1 h-5 bg-stone-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#561C08]/80 rounded-full transition-all"
                  style={{ width: `${pct(step.value, step.base)}%` }}
                />
              </div>
              <span className="hidden sm:inline sm:w-20 sm:shrink-0 text-right font-semibold text-stone-800">
                {step.value} ({pct(step.value, step.base)}%)
              </span>
            </div>
          ))}
          {stats.failed > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 text-xs font-sans">
              <div className="flex items-center justify-between sm:contents">
                <span className="sm:w-16 sm:shrink-0 text-rose-600">Failed</span>
                <span className="sm:hidden font-semibold text-rose-700">
                  {stats.failed} ({pct(stats.failed, stats.total)}%)
                </span>
              </div>
              <div className="flex-1 h-5 bg-rose-50 rounded-full overflow-hidden">
                <div
                  className="h-full bg-rose-500 rounded-full transition-all"
                  style={{ width: `${pct(stats.failed, stats.total)}%` }}
                />
              </div>
              <span className="hidden sm:inline sm:w-20 sm:shrink-0 text-right font-semibold text-rose-700">
                {stats.failed} ({pct(stats.failed, stats.total)}%)
              </span>
            </div>
          )}
        </div>

        <div className="flex gap-6 text-xs font-sans text-stone-500 pt-1 border-t border-stone-100">
          <span>Delivered rate: <strong className="text-stone-800">{deliveredRate}%</strong></span>
          <span>Read rate: <strong className="text-stone-800">{readRate}%</strong></span>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 pt-1 border-t border-stone-100">
          <button
            type="button"
            onClick={handleCopySummary}
            className="w-full sm:w-auto inline-flex items-center justify-center sm:justify-start gap-1.5 min-h-[44px] px-3 text-xs font-sans font-semibold text-stone-600 hover:text-stone-900 border border-stone-200 sm:border-0 rounded-xl sm:rounded-none"
          >
            {copiedSummary ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
            Copy summary
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!!exportState}
            className="w-full sm:w-auto inline-flex items-center justify-center sm:justify-start gap-1.5 min-h-[44px] px-3 text-xs font-sans font-semibold text-stone-600 hover:text-stone-900 disabled:opacity-50 border border-stone-200 sm:border-0 rounded-xl sm:rounded-none"
          >
            {exportState ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            {exportState ? `Exporting ${exportState.page}/${exportState.totalPages}…` : 'Export CSV'}
          </button>
          {exportState && (
            <button
              type="button"
              onClick={() => { exportCancelRef.current = true; }}
              className="w-full sm:w-auto inline-flex items-center justify-center sm:justify-start gap-1.5 min-h-[44px] px-3 text-xs font-sans font-semibold text-rose-600 hover:text-rose-800"
            >
              Cancel export
            </button>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_320px] gap-5">
        <div className="order-2 lg:order-1">
          <WhatsAppSectionBoundary section="Recipients">
            <RecipientsTable campaignId={campaign.id} refreshKey={recipientsRefreshKey} />
          </WhatsAppSectionBoundary>
        </div>

        <div className="order-1 lg:order-2 lg:sticky lg:top-5 lg:self-start bg-white border border-stone-200 rounded-2xl p-5 shadow-xs">
          <button
            type="button"
            onClick={() => setMobilePreviewOpen(o => !o)}
            className="w-full flex items-center justify-between lg:pointer-events-none lg:cursor-default mb-3"
          >
            <label className="block text-[10px] uppercase font-bold text-stone-500">Message preview</label>
            <span className="lg:hidden text-stone-400">
              {mobilePreviewOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </span>
          </button>
          <div className={mobilePreviewOpen ? 'block' : 'hidden lg:block'}>
          <WhatsAppSectionBoundary section="Preview">
          {campaign.preview ? (
            <div className="max-w-[280px] mx-auto bg-[#E5DDD5] rounded-2xl p-3">
              <div className="bg-white rounded-xl rounded-tl-sm shadow-sm p-3 space-y-1.5">
                {campaign.preview.header.kind === 'IMAGE' && campaign.preview.header.imageUrl && (
                  <img
                    src={campaign.preview.header.imageUrl}
                    alt="Header"
                    className="w-full h-28 object-cover rounded-lg -m-3 mb-1.5"
                    style={{ width: 'calc(100% + 1.5rem)' }}
                  />
                )}
                {campaign.preview.header.kind === 'TEXT' && campaign.preview.header.text && (
                  <p
                    className="text-sm font-bold text-stone-900"
                    style={{ fontFamily: EMOJI_SAFE_FONT }}
                  >
                    {sanitizeEmojiForPreview(campaign.preview.header.text)}
                  </p>
                )}
                <p
                  className="text-sm text-stone-800 whitespace-pre-line leading-snug"
                  style={{ fontFamily: EMOJI_SAFE_FONT }}
                >
                  {campaign.preview.body ? sanitizeEmojiForPreview(campaign.preview.body) : '—'}
                </p>
                {campaign.preview.footer && (
                  <p className="text-[11px] text-stone-400" style={{ fontFamily: EMOJI_SAFE_FONT }}>
                    {sanitizeEmojiForPreview(campaign.preview.footer)}
                  </p>
                )}
              </div>
              {campaign.preview.buttons.length > 0 && (
                <div className="mt-1.5 bg-white rounded-xl shadow-sm divide-y divide-stone-100 overflow-hidden">
                  {campaign.preview.buttons.map((button, i) => (
                    <div key={i} className="px-3 py-2 text-center text-[13px] font-medium text-blue-600" style={{ fontFamily: EMOJI_SAFE_FONT }}>
                      {button.text ? sanitizeEmojiForPreview(button.text) : (button.type === 'QUICK_REPLY' ? 'Quick reply' : 'Open link')}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-stone-400 font-sans">No preview available.</p>
          )}
          </WhatsAppSectionBoundary>
          </div>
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
        onSent={c => setCampaign(c)}
      />
    </div>
  );
};
