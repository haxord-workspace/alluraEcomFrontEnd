import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';
import { Plus, RefreshCw, MessageCircleOff, MoreVertical, Eye, Pencil, Copy, Trash2, ArrowUp, ArrowDown, Search } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { useShop } from '../../context/ShopContext';
import { useConfirm } from '../../context/ConfirmContext';
import { AdminPagination } from '../../components/admin/AdminPagination';
import { CampaignStatusBadge } from '../../components/admin/whatsapp/CampaignStatusBadge';
import { WhatsAppStatusBar, isWhatsAppBlocked, notSetUpReason } from '../../components/admin/whatsapp/WhatsAppStatusBar';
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

const ROW_MENU_WIDTH = 176;
const ROW_MENU_EST_HEIGHT = 170;
const MOBILE_BREAKPOINT = 768;

interface RowActionsMenuProps {
  campaign: WhatsAppCampaign;
  isOpen: boolean;
  busy: boolean;
  canCreate: boolean;
  onOpen: () => void;
  onClose: () => void;
  onView: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

/**
 * Row actions trigger + menu. Lives at module scope (not nested inside the page component) so its
 * identity — and therefore its internal `menuPos` state and refs — survives the page's re-renders.
 * Defining this inline inside the page previously meant every re-render created a *new* component
 * type, forcing React to remount every row's menu and wipe `menuPos` right after it was set, which
 * is why the menu silently failed to appear.
 */
const RowActionsMenu: React.FC<RowActionsMenuProps> = ({
  campaign: c,
  isOpen,
  busy,
  canCreate,
  onOpen,
  onClose,
  onView,
  onEdit,
  onDuplicate,
  onDelete,
}) => {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < MOBILE_BREAKPOINT
  );

  useEffect(() => {
    const onResize = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
      onClose();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Outside click (pointerdown, so the opening click itself never reaches this) + Escape + body scroll lock.
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || btnRef.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        btnRef.current?.focus();
        return;
      }
      if (!isMobile && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End')) {
        const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
        if (!items || items.length === 0) return;
        e.preventDefault();
        const list = Array.from(items);
        const current = list.indexOf(document.activeElement as HTMLButtonElement);
        let next: number;
        if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = list.length - 1;
        else if (e.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % list.length;
        else next = current < 0 ? list.length - 1 : (current - 1 + list.length) % list.length;
        list[next]?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    if (isMobile) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.removeEventListener('pointerdown', handlePointerDown, true);
        document.removeEventListener('keydown', handleKeyDown);
        document.body.style.overflow = prevOverflow;
      };
    }
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isMobile, onClose]);

  // Focus the first menu item once the (desktop) menu mounts, for keyboard users.
  useEffect(() => {
    if (isOpen && !isMobile) {
      menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    }
  }, [isOpen, isMobile]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isOpen) {
      onClose();
      return;
    }
    const rect = btnRef.current?.getBoundingClientRect();
    if (rect) {
      const openUpward = rect.bottom + ROW_MENU_EST_HEIGHT > window.innerHeight;
      setMenuPos({
        top: openUpward ? Math.max(8, rect.top - ROW_MENU_EST_HEIGHT) : rect.bottom + 4,
        left: Math.max(8, Math.min(rect.right - ROW_MENU_WIDTH, window.innerWidth - ROW_MENU_WIDTH - 8)),
      });
    }
    onOpen();
  };

  const itemClass = (destructive?: boolean) =>
    `w-full flex items-center gap-2 px-3 py-2.5 sm:py-2 text-left min-h-[48px] sm:min-h-0 ${
      destructive ? 'text-rose-700 hover:bg-rose-50' : 'text-stone-700 hover:bg-stone-50'
    }`;

  const menuItems = (
    <>
      <button type="button" role="menuitem" onClick={() => { onClose(); onView(); }} className={itemClass()}>
        <Eye size={13} /> View report
      </button>
      {c.status === 'DRAFT' && canCreate && (
        <button type="button" role="menuitem" onClick={() => { onClose(); onEdit(); }} className={itemClass()}>
          <Pencil size={13} /> Edit
        </button>
      )}
      {canCreate && (
        <button type="button" role="menuitem" onClick={() => { onClose(); onDuplicate(); }} className={itemClass()}>
          <Copy size={13} /> Edit as new copy
        </button>
      )}
      {['DRAFT', 'CANCELLED', 'FAILED'].includes(c.status) && canCreate && (
        <button type="button" role="menuitem" onClick={() => { onClose(); onDelete(); }} className={itemClass(true)}>
          <Trash2 size={13} /> Delete
        </button>
      )}
    </>
  );

  return (
    <div onClick={e => e.stopPropagation()}>
      <button
        ref={btnRef}
        type="button"
        onClick={handleToggle}
        disabled={busy}
        aria-label="Row actions"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        className="w-11 h-11 flex items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#561C08]"
      >
        <MoreVertical size={16} />
      </button>
      {isOpen && isMobile &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[60] bg-black/30" onClick={onClose} />
            <div
              ref={menuRef}
              role="menu"
              aria-label="Row actions"
              className="fixed z-[61] left-0 right-0 bottom-0 bg-white rounded-t-2xl shadow-lg py-1 text-sm font-sans pb-[env(safe-area-inset-bottom)]"
            >
              <div className="w-10 h-1 bg-stone-200 rounded-full mx-auto my-2" />
              {menuItems}
              <div className="border-t border-stone-100 mt-1 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full text-center px-3 py-3 min-h-[48px] font-semibold text-stone-500"
                >
                  Cancel
                </button>
              </div>
            </div>
          </>,
          document.body
        )}
      {isOpen && !isMobile && menuPos &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Row actions"
            style={{ position: 'fixed', top: menuPos.top, left: menuPos.left, width: ROW_MENU_WIDTH }}
            className="z-[61] bg-white border border-stone-200 rounded-xl shadow-lg py-1 text-xs font-sans"
          >
            {menuItems}
          </div>,
          document.body
        )}
    </div>
  );
};

export const AdminWhatsAppCampaignsPage: React.FC = () => {
  const navigate = useNavigate();
  const { hasPermission } = useAdmin();
  const { showToast } = useShop();
  const confirm = useConfirm();
  const canCreate = hasPermission('push_email_alerts', 'create');

  const [status, setStatus] = useState<WhatsAppMarketingStatus | null>(null);
  const [isStatusLoading, setIsStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState(false);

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

  const fetchStatus = useCallback(() => {
    setIsStatusLoading(true);
    setStatusError(false);
    getWhatsAppStatus()
      .then(setStatus)
      .catch(err => {
        if (!isNotDeployed(err)) {
          console.warn('Failed to load WhatsApp status:', err);
          setStatusError(true);
        }
      })
      .finally(() => setIsStatusLoading(false));
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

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

  const location = useLocation();
  useEffect(() => {
    setOpenMenuId(null);
  }, [location.pathname]);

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
            title={sendDisabled ? notSetUpReason(status) || 'WhatsApp campaigns are not set up on the server.' : undefined}
            className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] bg-[#561C08] hover:bg-[#561C08]/90 text-white rounded-xl text-xs font-sans font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            <Plus size={14} />
            <span>New campaign</span>
          </button>
        )}
      </div>

      <WhatsAppStatusBar status={status} isLoading={isStatusLoading} hasError={statusError} onRetry={fetchStatus} />
      {sendDisabled && canCreate && (
        <p className="text-[11px] font-sans text-rose-600 -mt-2">
          {notSetUpReason(status) || 'WhatsApp campaigns are not set up on the server.'} New campaigns are disabled until this is fixed.
        </p>
      )}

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
        <div className="p-4 border-b border-stone-200 flex flex-col gap-2.5">
          <div className="relative min-w-0">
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
          <div className="flex flex-col sm:flex-row gap-2.5">
            <select
              value={statusFilter}
              onChange={e => {
                setStatusFilter(e.target.value as 'All' | WhatsAppCampaignStatus);
                setPage(1);
              }}
              style={{ fontSize: 16 }}
              className="flex-1 min-w-0 min-h-[44px] px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-sans focus:outline-none focus:border-stone-800"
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
                className="flex-1 min-w-0 min-h-[44px] px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-sans focus:outline-none focus:border-stone-800"
              >
                <option value="All">All templates</option>
                {templateNames.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            )}
          </div>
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
              {campaigns.length === 0 && !search.trim() && statusFilter === 'All' && templateFilter === 'All' ? (
                <>
                  <p className="text-sm font-sans text-stone-600 font-semibold">No campaigns yet</p>
                  <p className="text-xs font-sans text-stone-400 mt-1 mb-3">Create your first WhatsApp campaign to reach opted-in customers.</p>
                  {canCreate && (
                    <button
                      onClick={() => navigate('/admin/whatsapp-campaigns/new')}
                      disabled={sendDisabled}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] bg-[#561C08] hover:bg-[#561C08]/90 text-white rounded-xl text-xs font-sans font-bold uppercase tracking-wider transition-colors disabled:opacity-50"
                    >
                      <Plus size={14} /> Create your first campaign
                    </button>
                  )}
                </>
              ) : (
                <p className="text-xs font-sans text-stone-500">No campaigns match these filters.</p>
              )}
            </div>
          ) : (
            <>
              {/* Mobile: cards */}
              <div className="md:hidden divide-y divide-stone-100">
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
                        <div><p className="text-[10px] text-stone-400">Delivered</p><p className="text-xs font-bold text-stone-800">{c.stats.delivered}</p></div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-center">
                        <div><p className="text-[10px] text-stone-400">Read</p><p className="text-xs font-bold text-stone-800">{c.stats.read}</p></div>
                        <div><p className="text-[10px] text-stone-400">Failed</p><p className="text-xs font-bold text-rose-700">{c.stats.failed}</p></div>
                      </div>
                      <p className="text-[10px] text-stone-400">
                        {c.status === 'SCHEDULED' && c.scheduledAt ? `Scheduled ${relativeTime(c.scheduledAt)}` : c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN') : '—'}
                      </p>
                    </button>
                    <div className="flex justify-end">
                      <RowActionsMenu
                        campaign={c}
                        isOpen={openMenuId === c.id}
                        busy={busyId === c.id}
                        canCreate={canCreate}
                        onOpen={() => setOpenMenuId(c.id)}
                        onClose={() => setOpenMenuId(null)}
                        onView={() => navigate(`/admin/whatsapp-campaigns/${c.id}`)}
                        onEdit={() => navigate(`/admin/whatsapp-campaigns/${c.id}/edit`)}
                        onDuplicate={() => handleDuplicate(c)}
                        onDelete={() => handleDelete(c)}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop: table */}
              <table className="hidden md:table w-full min-w-[900px] text-left text-xs font-sans border-collapse">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[10px]">
                    <th className="p-4 sticky left-0 bg-stone-50 z-10"><SortHeader label="Name" sortKeyValue="name" /></th>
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
                      className="group hover:bg-stone-50/70 cursor-pointer transition-colors"
                    >
                      <td className="p-4 font-serif text-stone-900 sticky left-0 bg-white group-hover:bg-stone-50 max-w-[220px] truncate" title={c.name}>{c.name}</td>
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
                      <td className="p-2">
                        <RowActionsMenu
                          campaign={c}
                          isOpen={openMenuId === c.id}
                          busy={busyId === c.id}
                          canCreate={canCreate}
                          onOpen={() => setOpenMenuId(c.id)}
                          onClose={() => setOpenMenuId(null)}
                          onView={() => navigate(`/admin/whatsapp-campaigns/${c.id}`)}
                          onEdit={() => navigate(`/admin/whatsapp-campaigns/${c.id}/edit`)}
                          onDuplicate={() => handleDuplicate(c)}
                          onDelete={() => handleDelete(c)}
                        />
                      </td>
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
