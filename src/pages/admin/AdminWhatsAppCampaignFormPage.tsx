import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Loader2, ChevronDown, ChevronUp } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { useShop } from '../../context/ShopContext';
import { getAdminCoupons } from '../../service/coupons';
import {
  getWhatsAppStatus,
  getWhatsAppTemplates,
  getWhatsAppCampaign,
  createWhatsAppCampaign,
  updateWhatsAppCampaign,
  whatsappCampaignErrorMessage,
  whatsappCampaignFieldErrors,
  isNotDeployed,
} from '../../service/whatsappCampaigns';
import { WhatsAppStatusBar } from '../../components/admin/whatsapp/WhatsAppStatusBar';
import { TemplatePicker } from '../../components/admin/whatsapp/TemplatePicker';
import { TemplateFields } from '../../components/admin/whatsapp/TemplateFields';
import { WhatsAppPreview } from '../../components/admin/whatsapp/WhatsAppPreview';
import { AudienceSelector } from '../../components/admin/whatsapp/AudienceSelector';
import { TestSendDialog } from '../../components/admin/whatsapp/TestSendDialog';
import { SendDialog } from '../../components/admin/whatsapp/SendDialog';
import type { Coupon } from '../../types';
import type {
  WhatsAppTemplate,
  WhatsAppCampaign,
  WhatsAppCampaignInput,
  WhatsAppAudience,
  WhatsAppButtonValue,
  WhatsAppMarketingStatus,
  WhatsAppAudiencePreview,
} from '../../types/whatsappCampaign';

const snapshotOf = (input: WhatsAppCampaignInput) => JSON.stringify(input);

export const AdminWhatsAppCampaignFormPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { hasPermission } = useAdmin();
  const { showToast } = useShop();
  const canCreate = hasPermission('push_email_alerts', 'create');

  const [campaignId, setCampaignId] = useState<string | null>(id || null);
  const [campaign, setCampaign] = useState<WhatsAppCampaign | null>(null);

  const [status, setStatus] = useState<WhatsAppMarketingStatus | null>(null);
  const [isStatusLoading, setIsStatusLoading] = useState(true);

  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [isTemplatesLoading, setIsTemplatesLoading] = useState(true);
  const [isRefreshingTemplates, setIsRefreshingTemplates] = useState(false);

  const [coupons, setCoupons] = useState<Coupon[]>([]);

  const [name, setName] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<WhatsAppTemplate | null>(null);
  const [headerMediaUrl, setHeaderMediaUrl] = useState<string | undefined>(undefined);
  const [headerText, setHeaderText] = useState<string | undefined>(undefined);
  const [bodyValues, setBodyValues] = useState<string[]>([]);
  const [buttonValues, setButtonValues] = useState<WhatsAppButtonValue[]>([]);
  const [couponCode, setCouponCode] = useState<string | undefined>(undefined);
  const [audience, setAudience] = useState<WhatsAppAudience>({ type: 'ALL' });
  const [audiencePreview, setAudiencePreview] = useState<WhatsAppAudiencePreview | null>(null);

  const [isLoading, setIsLoading] = useState(!!id);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notDeployed, setNotDeployed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);

  const [testOpen, setTestOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);

  const savedSnapshotRef = useRef<string>('');

  const buildInput = (): WhatsAppCampaignInput => ({
    name,
    templateName: selectedTemplate?.name || '',
    templateLanguage: selectedTemplate?.language || '',
    headerMediaUrl,
    headerText,
    bodyValues,
    buttonValues: buttonValues.length ? buttonValues : undefined,
    couponCode,
    audience,
  });

  const isDirty = !isLoading && savedSnapshotRef.current !== snapshotOf(buildInput());

  // Warn on an actual page unload (reload/close tab) while there are unsaved changes
  useEffect(() => {
    if (!isDirty || isSaving) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty, isSaving]);

  useEffect(() => {
    getWhatsAppStatus()
      .then(setStatus)
      .catch(err => {
        if (!isNotDeployed(err)) console.warn('Failed to load WhatsApp status:', err);
      })
      .finally(() => setIsStatusLoading(false));

    getAdminCoupons().then(setCoupons).catch(() => setCoupons([]));
  }, []);

  const fetchTemplates = async (refresh = false) => {
    refresh ? setIsRefreshingTemplates(true) : setIsTemplatesLoading(true);
    try {
      const list = await getWhatsAppTemplates(refresh);
      setTemplates(list);
    } catch (err) {
      if (!isNotDeployed(err)) showToast(whatsappCampaignErrorMessage(err, 'Could not load templates'), 'error');
    } finally {
      refresh ? setIsRefreshingTemplates(false) : setIsTemplatesLoading(false);
    }
  };

  useEffect(() => {
    fetchTemplates(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load the existing draft when editing
  useEffect(() => {
    if (!id) {
      savedSnapshotRef.current = snapshotOf(buildInput());
      return;
    }
    setIsLoading(true);
    setLoadError(null);
    getWhatsAppCampaign(id)
      .then(c => {
        if (c.status !== 'DRAFT') {
          navigate(`/admin/whatsapp-campaigns/${id}`, { replace: true });
          return;
        }
        setCampaign(c);
        setCampaignId(c.id);
        setName(c.name);
        setHeaderMediaUrl(c.headerMediaUrl || undefined);
        setHeaderText(c.headerText || undefined);
        setBodyValues(c.bodyValues || []);
        setButtonValues(c.buttonValues || []);
        setCouponCode(c.couponCode || undefined);
        setAudience(c.audience || { type: 'ALL' });
      })
      .catch(err => {
        setLoadError(isNotDeployed(err) ? null : whatsappCampaignErrorMessage(err, 'Could not load this campaign'));
        setNotDeployed(isNotDeployed(err));
      })
      .finally(() => setIsLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Once templates have loaded and we know which template the draft used, select it
  useEffect(() => {
    if (!campaign || templates.length === 0 || selectedTemplate) return;
    const match = templates.find(t => t.name === campaign.templateName);
    if (match) setSelectedTemplate(match);
  }, [campaign, templates, selectedTemplate]);

  // After loading (create or edit), the current form IS the saved state
  useEffect(() => {
    if (!isLoading) savedSnapshotRef.current = snapshotOf(buildInput());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading]);

  const handleSelectTemplate = (template: WhatsAppTemplate) => {
    setSelectedTemplate(template);
    setHeaderMediaUrl(undefined);
    setHeaderText(undefined);
    setBodyValues(new Array(template.body.variableCount).fill(''));
    setButtonValues([]);
    setCouponCode(undefined);
  };

  const validate = (): string | null => {
    if (!name.trim()) return 'Campaign name is required.';
    if (!selectedTemplate) return 'Choose a template.';
    return null;
  };

  const handleSaveDraft = async () => {
    const err = validate();
    if (err) {
      setFormError(err);
      showToast(err, 'error');
      return;
    }
    setFormError(null);
    setFieldErrors({});
    setIsSaving(true);
    try {
      const input = buildInput();
      if (campaignId) {
        const prev = JSON.parse(savedSnapshotRef.current || '{}') as Partial<WhatsAppCampaignInput>;
        const changed: Partial<WhatsAppCampaignInput> = {};
        (Object.keys(input) as (keyof WhatsAppCampaignInput)[]).forEach(key => {
          if (JSON.stringify(input[key]) !== JSON.stringify(prev[key])) {
            (changed as any)[key] = input[key];
          }
        });
        const updated = await updateWhatsAppCampaign(campaignId, changed);
        setCampaign(updated);
        savedSnapshotRef.current = snapshotOf(input);
        showToast('Draft updated', 'success');
      } else {
        const created = await createWhatsAppCampaign(input);
        setCampaign(created);
        setCampaignId(created.id);
        savedSnapshotRef.current = snapshotOf(input);
        showToast('Draft saved', 'success');
        navigate(`/admin/whatsapp-campaigns/${created.id}/edit`, { replace: true });
      }
    } catch (err) {
      setFieldErrors(whatsappCampaignFieldErrors(err));
      setFormError(whatsappCampaignErrorMessage(err, 'Could not save this campaign'));
      showToast(whatsappCampaignErrorMessage(err, 'Could not save this campaign'), 'error');
    } finally {
      setIsSaving(false);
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

  if (loadError) {
    return <p className="p-12 text-center text-xs font-sans text-rose-600">{loadError}</p>;
  }

  const templateApproved = selectedTemplate?.status?.toUpperCase() === 'APPROVED';
  const canTestOrSend = canCreate && templateApproved;

  const previewPane = (
    <WhatsAppPreview
      template={selectedTemplate}
      headerMediaUrl={headerMediaUrl}
      headerText={headerText}
      bodyValues={bodyValues}
      buttonValues={buttonValues}
    />
  );

  return (
    <div className="space-y-5 pb-24 lg:pb-10">
      <div>
        <h1 className="font-serif text-2xl text-[#561C08]">{campaignId ? 'Edit Campaign' : 'New Campaign'}</h1>
      </div>

      <WhatsAppStatusBar status={status} isLoading={isStatusLoading} />

      <div className="grid lg:grid-cols-[1fr_340px] gap-5">
        <div className="space-y-5">
          <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4 shadow-xs">
            <div>
              <label className="block text-[10px] uppercase font-bold text-stone-500 mb-1">Campaign name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                style={{ fontSize: 16 }}
                className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
              />
            </div>
            <div>
              <label className="block text-[10px] uppercase font-bold text-stone-500 mb-1">Template *</label>
              <TemplatePicker
                templates={templates}
                selectedName={selectedTemplate?.name || ''}
                onSelect={handleSelectTemplate}
                onRefresh={() => fetchTemplates(true)}
                isLoading={isTemplatesLoading}
                isRefreshing={isRefreshingTemplates}
              />
            </div>
          </div>

          {selectedTemplate && (
            <div className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs">
              <TemplateFields
                template={selectedTemplate}
                headerMediaUrl={headerMediaUrl}
                onHeaderMediaUrlChange={setHeaderMediaUrl}
                headerText={headerText}
                onHeaderTextChange={setHeaderText}
                bodyValues={bodyValues}
                onBodyValuesChange={setBodyValues}
                buttonValues={buttonValues}
                onButtonValuesChange={setButtonValues}
                couponCode={couponCode}
                onCouponCodeChange={setCouponCode}
                coupons={coupons}
                fieldErrors={fieldErrors}
              />
            </div>
          )}

          {/* Mobile preview toggle */}
          <div className="lg:hidden">
            <button
              type="button"
              onClick={() => setMobilePreviewOpen(o => !o)}
              className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 bg-white border border-stone-200 rounded-xl text-xs font-sans font-semibold text-stone-700"
            >
              <span>Preview</span>
              {mobilePreviewOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            {mobilePreviewOpen && <div className="mt-3">{previewPane}</div>}
          </div>

          <div className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs">
            <label className="block text-[10px] uppercase font-bold text-stone-500 mb-3">Audience</label>
            <AudienceSelector
              audience={audience}
              onChange={setAudience}
              dailyLimit={status?.dailyLimit ?? 0}
              sentInLast24Hours={status?.sentInLast24Hours ?? 0}
              onPreviewChange={setAudiencePreview}
            />
          </div>

          {formError && <p className="text-xs font-sans text-rose-600">{formError}</p>}
        </div>

        {/* Desktop: sticky preview sidebar */}
        <div className="hidden lg:block">
          <div className="sticky top-5 bg-white border border-stone-200 rounded-2xl p-5 shadow-xs">
            {previewPane}
          </div>
        </div>
      </div>

      {/* Action bar — sticky at the bottom on mobile */}
      <div className="lg:static fixed lg:relative bottom-0 left-0 right-0 lg:bottom-auto bg-white border-t lg:border-t-0 lg:border border-stone-200 lg:rounded-2xl p-4 flex flex-wrap items-center justify-end gap-3 shadow-[0_-4px_12px_rgba(0,0,0,0.04)] lg:shadow-xs z-10">
        {campaignId && canTestOrSend && (
          <button
            type="button"
            onClick={() => setTestOpen(true)}
            className="px-4 py-2.5 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50"
          >
            Test
          </button>
        )}
        {campaignId && !canTestOrSend && selectedTemplate && (
          <span className="text-[11px] text-amber-700 font-sans">Waiting for Meta approval</span>
        )}
        <button
          type="button"
          onClick={handleSaveDraft}
          disabled={isSaving}
          className="px-4 py-2.5 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50 disabled:opacity-50 flex items-center gap-2"
        >
          {isSaving && <Loader2 size={13} className="animate-spin" />}
          Save draft
        </button>
        {campaignId && canTestOrSend && (
          <button
            type="button"
            onClick={() => setSendOpen(true)}
            disabled={(audiencePreview?.willReceive ?? 0) === 0}
            className="px-5 py-2.5 min-h-[44px] bg-[#561C08] hover:bg-[#561C08]/90 text-white rounded-xl text-xs font-sans font-bold uppercase tracking-wider disabled:opacity-50"
          >
            Send
          </button>
        )}
      </div>

      {campaignId && (
        <TestSendDialog
          open={testOpen}
          onClose={() => setTestOpen(false)}
          campaignId={campaignId}
          onSuccess={msg => showToast(msg, 'success')}
        />
      )}
      {campaignId && campaign && (
        <SendDialog
          open={sendOpen}
          onClose={() => setSendOpen(false)}
          campaign={campaign}
          willReceive={audiencePreview?.willReceive ?? 0}
          onSent={c => {
            setCampaign(c);
            navigate(`/admin/whatsapp-campaigns/${c.id}`);
          }}
        />
      )}
    </div>
  );
};
