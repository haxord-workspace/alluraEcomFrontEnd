import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Loader2, ChevronDown, ChevronUp, Check, X as XIcon, Sun, Moon, Bookmark, Trash2, Pencil, Copy } from 'lucide-react';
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
  whatsappCampaignDisplayMessage,
  whatsappCampaignFieldErrors,
  whatsappCampaignErrorCode,
  isCampaignStateConflict,
  isNotDeployed,
} from '../../service/whatsappCampaigns';
import { WhatsAppStatusBar } from '../../components/admin/whatsapp/WhatsAppStatusBar';
import { TemplatePicker } from '../../components/admin/whatsapp/TemplatePicker';
import { TemplateFields } from '../../components/admin/whatsapp/TemplateFields';
import { WhatsAppPreview } from '../../components/admin/whatsapp/WhatsAppPreview';
import { AudienceSelector } from '../../components/admin/whatsapp/AudienceSelector';
import { TestSendDialog } from '../../components/admin/whatsapp/TestSendDialog';
import { SendDialog } from '../../components/admin/whatsapp/SendDialog';
import { readLocal, writeLocal, removeLocal } from '../../utils/whatsappLocalStore';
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
const STOREFRONT_ORIGIN = typeof window !== 'undefined' ? window.location.origin : '';
const AUTOSAVE_DEBOUNCE_MS = 2000;

interface AutosavedDraft {
  input: WhatsAppCampaignInput;
  savedAt: string;
}

interface PresetValues {
  headerMediaUrl?: string;
  headerText?: string;
  bodyValues: string[];
  buttonValues: WhatsAppButtonValue[];
  couponCode?: string;
}

interface PresetEntry {
  id: string;
  name: string;
  values: PresetValues;
}

interface ChecklistItem {
  key: string;
  label: string;
  pass: boolean;
  fieldId?: string;
}

export const AdminWhatsAppCampaignFormPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { hasPermission, currentAdmin } = useAdmin();
  const { showToast } = useShop();
  const canCreate = hasPermission('push_email_alerts', 'create');
  const adminId = currentAdmin?.id || '';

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
  const [previewName, setPreviewName] = useState('Ayesha');
  const [previewTheme, setPreviewTheme] = useState<'light' | 'dark'>('light');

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

  // Best-effort in-app navigation guard: BrowserRouter (not a data router) has no useBlocker,
  // so this intercepts clicks on any in-app link (sidebar, breadcrumbs, etc.) while the form is
  // dirty, and confirms before letting the click through.
  useEffect(() => {
    if (!isDirty || isSaving) return;
    const handler = (e: MouseEvent) => {
      const anchor = (e.target as HTMLElement)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute('href') || '';
      if (!href || href.startsWith('#')) return;
      const ok = window.confirm('You have unsaved changes. Leave this page without saving?');
      if (!ok) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener('click', handler, true);
    return () => document.removeEventListener('click', handler, true);
  }, [isDirty, isSaving]);

  // ─── Autosave (new campaigns only) + restore banner ───────────────────────
  const [restoreBanner, setRestoreBanner] = useState<AutosavedDraft | null>(null);
  const [restoreDismissed, setRestoreDismissed] = useState(false);

  // On first mount of a brand-new (unsaved) campaign, offer to restore an autosaved draft
  useEffect(() => {
    if (id) return; // editing an existing draft — autosave/restore only applies to "new"
    const saved = readLocal<AutosavedDraft | null>(adminId, 'draft-autosave', null);
    if (saved && (saved.input.name?.trim() || saved.input.templateName)) {
      setRestoreBanner(saved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced autosave while creating a brand-new campaign
  useEffect(() => {
    if (id || isLoading || restoreBanner) return; // don't autosave over an un-actioned restore banner
    const input = buildInput();
    if (!input.name?.trim() && !input.templateName) return; // nothing worth saving yet
    const timer = setTimeout(() => {
      writeLocal<AutosavedDraft>(adminId, 'draft-autosave', { input, savedAt: new Date().toISOString() });
    }, AUTOSAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isLoading, restoreBanner, name, selectedTemplate, headerMediaUrl, headerText, bodyValues, buttonValues, couponCode, audience]);

  const handleRestoreDraft = () => {
    if (!restoreBanner) return;
    const { input } = restoreBanner;
    setName(input.name || '');
    const match = templates.find(t => t.name === input.templateName) || null;
    if (match) setSelectedTemplate(match);
    setHeaderMediaUrl(input.headerMediaUrl || undefined);
    setHeaderText(input.headerText || undefined);
    setBodyValues(input.bodyValues || []);
    setButtonValues(input.buttonValues || []);
    setCouponCode(input.couponCode || undefined);
    setAudience(input.audience || { type: 'ALL' });
    setRestoreBanner(null);
  };

  const handleDiscardDraft = () => {
    removeLocal(adminId, 'draft-autosave');
    setRestoreBanner(null);
    setRestoreDismissed(true);
  };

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
      if (refresh) showToast('Templates refreshed', 'success');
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

  // Once templates have loaded, select the one this draft used — falling back to the server's
  // templateSnapshot when it's missing from the live list, or no longer APPROVED/supported there
  // (BUG 5: the dropdown must still show what was actually saved, not silently drop it).
  useEffect(() => {
    if (!campaign || selectedTemplate) return;
    if (templates.length === 0 && !campaign.templateSnapshot) return;
    const match = templates.find(t => t.name === campaign.templateName);
    if (match) {
      setSelectedTemplate(match);
    } else if (campaign.templateSnapshot) {
      setSelectedTemplate(campaign.templateSnapshot);
    } else if (templates.length > 0) {
      // No snapshot and no match: nothing usable to render fields against.
    }
  }, [campaign, templates, selectedTemplate]);

  // The effective template list the picker shows: the live list, plus the saved template's
  // snapshot as a fallback option when it isn't (or isn't any more) in that live list.
  const effectiveTemplates = useMemo(() => {
    if (!campaign?.templateSnapshot) return templates;
    const alreadyListed = templates.some(t => t.name === campaign.templateSnapshot!.name);
    return alreadyListed ? templates : [...templates, campaign.templateSnapshot];
  }, [templates, campaign]);

  // After loading (create or edit), the current form IS the saved state
  useEffect(() => {
    if (!isLoading) savedSnapshotRef.current = snapshotOf(buildInput());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading]);

  const handleSelectTemplate = (template: WhatsAppTemplate) => {
    setSelectedTemplate(template);
    setHeaderMediaUrl(undefined);
    setHeaderText(undefined);
    // BUG 4: {{1}} defaults to "{name}" (the customer's name), not empty.
    const nextBodyValues = new Array(template.body.variableCount).fill('');
    if (template.body.variableCount > 0) nextBodyValues[0] = '{name}';
    setBodyValues(nextBodyValues);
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
        removeLocal(adminId, 'draft-autosave'); // the draft is now saved server-side; nothing left to restore
        showToast('Draft saved', 'success');
        navigate(`/admin/whatsapp-campaigns/${created.id}/edit`, { replace: true });
      }
    } catch (err) {
      setFieldErrors(whatsappCampaignFieldErrors(err));
      const message = whatsappCampaignDisplayMessage(err, 'Could not save this campaign');
      setFormError(message);
      showToast(message, 'error');
      const code = whatsappCampaignErrorCode(err);
      if (code === 'TEMPLATE_NOT_FOUND') {
        fetchTemplates(true);
      } else if (isCampaignStateConflict(err) && campaignId) {
        getWhatsAppCampaign(campaignId).then(setCampaign).catch(() => {});
      } else if (code === 'EMPTY_AUDIENCE') {
        goToField('wa-field-audience');
      }
    } finally {
      setIsSaving(false);
    }
  };

  // Ctrl/Cmd+S saves the draft instead of triggering the browser's save-page dialog
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!isSaving) handleSaveDraft();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSaving, name, selectedTemplate, headerMediaUrl, headerText, bodyValues, buttonValues, couponCode, audience, campaignId]);

  // ─── Presets, per template name ────────────────────────────────────────
  const presetsBucket = selectedTemplate ? `presets:${selectedTemplate.name}` : '';
  const [presets, setPresets] = useState<PresetEntry[]>([]);
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);

  useEffect(() => {
    if (!presetsBucket) { setPresets([]); return; }
    setPresets(readLocal<PresetEntry[]>(adminId, presetsBucket, []));
  }, [presetsBucket, adminId]);

  const currentPresetValues = (): PresetValues => ({ headerMediaUrl, headerText, bodyValues, buttonValues, couponCode });

  const savePreset = () => {
    if (!presetsBucket) return;
    const presetName = window.prompt('Name this preset:');
    if (!presetName) return;
    const next = [...presets.filter(p => p.name !== presetName), { id: `${Date.now()}`, name: presetName, values: currentPresetValues() }];
    setPresets(next);
    writeLocal(adminId, presetsBucket, next);
  };

  const loadPreset = (preset: PresetEntry) => {
    setHeaderMediaUrl(preset.values.headerMediaUrl);
    setHeaderText(preset.values.headerText);
    setBodyValues(preset.values.bodyValues);
    setButtonValues(preset.values.buttonValues);
    setCouponCode(preset.values.couponCode);
    setPresetMenuOpen(false);
  };

  const renamePreset = (preset: PresetEntry) => {
    const nextName = window.prompt('Rename preset:', preset.name);
    if (!nextName || nextName === preset.name) return;
    const next = presets.map(p => (p.id === preset.id ? { ...p, name: nextName } : p));
    setPresets(next);
    writeLocal(adminId, presetsBucket, next);
  };

  const deletePreset = (preset: PresetEntry) => {
    const next = presets.filter(p => p.id !== preset.id);
    setPresets(next);
    if (next.length === 0) removeLocal(adminId, presetsBucket);
    else writeLocal(adminId, presetsBucket, next);
  };

  const goToField = (fieldId: string) => {
    const el = document.getElementById(fieldId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (el instanceof HTMLElement) el.focus({ preventScroll: true });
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

  const headerOk = selectedTemplate?.header?.format !== 'IMAGE' || !!headerMediaUrl;
  const variablesOk = !selectedTemplate || bodyValues.slice(0, selectedTemplate.body.variableCount).every(v => !!v?.trim());
  const buttonsOk = !selectedTemplate || (selectedTemplate.buttons || []).every(b => {
    if (b.type === 'URL' && b.dynamic) return !!buttonValues.find(v => v.index === b.index)?.value?.trim();
    if (b.type === 'COPY_CODE') return !!couponCode;
    return true;
  });
  const audienceOk = (audiencePreview?.willReceive ?? 0) > 0;

  const checklist: ChecklistItem[] = [
    { key: 'name', label: 'Campaign name filled', pass: !!name.trim(), fieldId: 'wa-field-name' },
    { key: 'template', label: 'Template approved and supported', pass: !!selectedTemplate && templateApproved && selectedTemplate.supported, fieldId: 'wa-field-template' },
    { key: 'header', label: 'Header image uploaded', pass: headerOk, fieldId: 'wa-field-fields' },
    { key: 'variables', label: 'All variables filled', pass: variablesOk, fieldId: 'wa-field-fields' },
    { key: 'buttons', label: 'Button values / coupon filled', pass: buttonsOk, fieldId: 'wa-field-fields' },
    { key: 'audience', label: 'Audience greater than 0', pass: audienceOk, fieldId: 'wa-field-audience' },
  ];
  const checklistPassed = checklist.every(item => item.pass);

  const previewPane = (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={previewName}
          onChange={e => setPreviewName(e.target.value)}
          placeholder="Preview as… (try blank, or a long name)"
          aria-label="Preview as customer name"
          style={{ fontSize: 16 }}
          className="flex-1 min-h-[40px] px-2.5 py-1.5 bg-stone-50 border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-stone-800"
        />
        <button
          type="button"
          onClick={() => setPreviewTheme(t => (t === 'light' ? 'dark' : 'light'))}
          aria-label="Toggle preview theme"
          title="Toggle light/dark preview"
          className="w-10 h-10 flex items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50"
        >
          {previewTheme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
        </button>
      </div>
      <p className="text-[10px] text-allura-muted">
        {'{name}'} is replaced by each customer's own first name when sent. If a customer has no saved name, the message says "there" (for example, "Hi there"). Names longer than 30 characters are cut.
      </p>
      <WhatsAppPreview
        template={selectedTemplate}
        headerMediaUrl={headerMediaUrl}
        headerText={headerText}
        bodyValues={bodyValues}
        buttonValues={buttonValues}
        previewName={previewName}
        theme={previewTheme}
      />
    </div>
  );

  return (
    <div className="space-y-5 pb-24 lg:pb-10">
      <div>
        <h1 className="font-serif text-2xl text-[#561C08]">{campaignId ? 'Edit Campaign' : 'New Campaign'}</h1>
      </div>

      <WhatsAppStatusBar status={status} isLoading={isStatusLoading} />

      {restoreBanner && !restoreDismissed && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          <p className="text-xs font-sans text-amber-900">
            Restore your unsaved campaign "{restoreBanner.input.name || 'Untitled'}" from {new Date(restoreBanner.savedAt).toLocaleString('en-IN')}?
          </p>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="px-3 py-1.5 min-h-[36px] text-xs font-sans font-semibold text-amber-800 hover:underline"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleRestoreDraft}
              className="px-3 py-1.5 min-h-[36px] text-xs font-sans font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg"
            >
              Restore
            </button>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-[1fr_340px] gap-5">
        <div className="space-y-5">
          <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4 shadow-xs">
            <div>
              <label className="block text-[10px] uppercase font-bold text-stone-500 mb-1">Campaign name *</label>
              <input
                id="wa-field-name"
                type="text"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                style={{ fontSize: 16 }}
                className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
              />
            </div>
            <div id="wa-field-template">
              <label className="block text-[10px] uppercase font-bold text-stone-500 mb-1">Template *</label>
              <TemplatePicker
                templates={effectiveTemplates}
                selectedName={selectedTemplate?.name || ''}
                onSelect={handleSelectTemplate}
                onRefresh={() => fetchTemplates(true)}
                isLoading={isTemplatesLoading}
                isRefreshing={isRefreshingTemplates}
              />
            </div>
          </div>

          <RequestTemplateCard />

          {selectedTemplate && (
            <div id="wa-field-fields" className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <p className="text-[10px] uppercase font-bold text-stone-500">Field presets</p>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setPresetMenuOpen(o => !o)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 min-h-[32px] text-[11px] font-sans font-semibold border border-stone-200 rounded-lg text-stone-600 hover:bg-stone-50"
                  >
                    <Bookmark size={12} /> Presets{presets.length > 0 ? ` (${presets.length})` : ''}
                  </button>
                  {presetMenuOpen && (
                    <div className="absolute right-0 z-20 mt-1 w-60 bg-white border border-stone-200 rounded-xl shadow-lg py-1 text-xs font-sans">
                      <button
                        type="button"
                        onClick={() => { savePreset(); setPresetMenuOpen(false); }}
                        className="w-full text-left px-3 py-2 hover:bg-stone-50 font-semibold text-[#561C08]"
                      >
                        + Save current as preset
                      </button>
                      {presets.length > 0 && <div className="border-t border-stone-100 my-1" />}
                      {presets.map(preset => (
                        <div key={preset.id} className="flex items-center justify-between px-3 py-2 hover:bg-stone-50">
                          <button type="button" onClick={() => loadPreset(preset)} className="flex-1 text-left truncate">
                            {preset.name}
                          </button>
                          <button type="button" onClick={() => renamePreset(preset)} aria-label={`Rename ${preset.name}`} className="text-stone-400 hover:text-stone-700 ml-1">
                            <Pencil size={12} />
                          </button>
                          <button type="button" onClick={() => deletePreset(preset)} aria-label={`Delete ${preset.name}`} className="text-rose-500 hover:text-rose-700 ml-1">
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <TemplateFields
                template={selectedTemplate}
                resetKey={`${campaignId || 'new'}-${selectedTemplate.name}`}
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
                storefrontOrigin={STOREFRONT_ORIGIN}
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

          <div id="wa-field-audience" className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs">
            <label className="block text-[10px] uppercase font-bold text-stone-500 mb-3">Audience</label>
            <AudienceSelector
              audience={audience}
              onChange={setAudience}
              dailyLimit={status?.dailyLimit ?? 0}
              sentInLast24Hours={status?.sentInLast24Hours ?? 0}
              onPreviewChange={setAudiencePreview}
            />
          </div>

          {/* Readiness checklist */}
          <div className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs">
            <label className="block text-[10px] uppercase font-bold text-stone-500 mb-3">Readiness checklist</label>
            <ul className="space-y-2">
              {checklist.map(item => (
                <li key={item.key} className="flex items-center justify-between gap-2 text-xs font-sans">
                  <span className="flex items-center gap-2">
                    {item.pass ? (
                      <Check size={14} className="text-emerald-600 shrink-0" />
                    ) : (
                      <XIcon size={14} className="text-rose-500 shrink-0" />
                    )}
                    <span className={item.pass ? 'text-stone-600' : 'text-stone-800 font-medium'}>{item.label}</span>
                  </span>
                  {!item.pass && item.fieldId && (
                    <button
                      type="button"
                      onClick={() => goToField(item.fieldId!)}
                      className="text-[11px] font-semibold text-[#561C08] hover:underline shrink-0"
                    >
                      Go to field
                    </button>
                  )}
                </li>
              ))}
            </ul>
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
            disabled={!checklistPassed}
            title={!checklistPassed ? 'Complete the readiness checklist first' : undefined}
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
          defaultName={previewName}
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

/** No API call — just builds a copy-pasteable description an admin can paste into a request to the dev/Meta team. */
const RequestTemplateCard: React.FC = () => {
  const [purpose, setPurpose] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const text = [
      'New WhatsApp template request',
      '--------------------------------',
      `Purpose: ${purpose.trim() || '(describe what this message is for)'}`,
      'Category: MARKETING',
      'Header: (none / image / text — specify)',
      'Body variables needed: (list what changes per customer, e.g. {{1}} name, {{2}} offer)',
      'Buttons needed: (URL / quick reply / copy code — specify)',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable — nothing to fall back to safely, just leave the button idle
    }
  };

  return (
    <div className="bg-stone-50 border border-dashed border-stone-300 rounded-2xl p-4">
      <p className="text-xs font-sans font-semibold text-stone-700">Don't see the template you need?</p>
      <p className="text-[11px] text-allura-muted mt-0.5 mb-2">
        Describe it below, then copy the request to send to your Meta/WhatsApp template approver. This doesn't create anything automatically.
      </p>
      <textarea
        value={purpose}
        onChange={e => setPurpose(e.target.value)}
        placeholder="e.g. A reminder for customers with items left in their cart"
        rows={2}
        style={{ fontSize: 16 }}
        className="w-full p-2.5 bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800 text-xs"
      />
      <button
        type="button"
        onClick={handleCopy}
        className="mt-2 flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-[11px] font-sans font-semibold border border-stone-200 rounded-lg text-stone-700 hover:bg-white"
      >
        <Copy size={12} /> {copied ? 'Copied!' : 'Copy request'}
      </button>
    </div>
  );
};
