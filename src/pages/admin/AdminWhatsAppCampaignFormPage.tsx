import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAdmin } from '../../context/AdminContext';
import { useShop } from '../../context/ShopContext';
import { getAdminCoupons } from '../../service/coupons';
import { getAdminCollections } from '../../service/collection';
import { getCategories } from '../../service/category';
import {
  getWhatsAppStatus,
  getWhatsAppTemplates,
  getWhatsAppCampaigns,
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
import { WhatsAppSectionBoundary } from '../../components/admin/whatsapp/WhatsAppErrorBoundary';
import { TemplatePicker } from '../../components/admin/whatsapp/TemplatePicker';
import { TemplateFields } from '../../components/admin/whatsapp/TemplateFields';
import { WhatsAppPreview } from '../../components/admin/whatsapp/WhatsAppPreview';
import { AudienceSelector } from '../../components/admin/whatsapp/AudienceSelector';
import { TestSendDialog } from '../../components/admin/whatsapp/TestSendDialog';
import { SendDialog } from '../../components/admin/whatsapp/SendDialog';
import {
  TemplateLayoutEditor,
  type CustomVersionDraft,
} from '../../components/admin/whatsapp/TemplateLayoutEditor';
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
  const { hasPermission, currentAdmin, banners } = useAdmin();
  const { showToast } = useShop();
  const canCreate = hasPermission('push_email_alerts', 'create');
  const adminId = currentAdmin?.id || '';

  const [campaignId, setCampaignId] = useState<string | null>(id || null);
  const [campaign, setCampaign] = useState<WhatsAppCampaign | null>(null);

  const [status, setStatus] = useState<WhatsAppMarketingStatus | null>(null);
  const [isStatusLoading, setIsStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState(false);

  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [isTemplatesLoading, setIsTemplatesLoading] = useState(true);
  const [isRefreshingTemplates, setIsRefreshingTemplates] = useState(false);

  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [collectionLinkOptions, setCollectionLinkOptions] = useState<{ name: string; slug: string }[]>([]);
  const [categoryLinkOptions, setCategoryLinkOptions] = useState<{ name: string; slug: string }[]>([]);
  const [isLoadingLinks, setIsLoadingLinks] = useState(false);
  const [linksLoadError, setLinksLoadError] = useState(false);
  const [previousHeaderImages, setPreviousHeaderImages] = useState<string[]>([]);
  const [existingCampaigns, setExistingCampaigns] = useState<{ id: string; name: string }[]>([]);
  const [activeStep, setActiveStep] = useState(1);
  const stepRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null]);
  const mobilePreviewRef = useRef<HTMLDivElement | null>(null);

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

  // Local-only layout editor & drafts (never sent to API)
  const [editorOpen, setEditorOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState<CustomVersionDraft | null>(null);
  const [approvalPhotoNote, setApprovalPhotoNote] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!selectedTemplate) {
      setCustomDraft(null);
      setApprovalPhotoNote(undefined);
      return;
    }
    setCustomDraft(readLocal<CustomVersionDraft | null>(adminId, `custom-version:${selectedTemplate.name}`, null));
    setApprovalPhotoNote(readLocal<string | undefined>(adminId, `approval-photo:${selectedTemplate.name}`, undefined));
  }, [adminId, selectedTemplate]);

  const savedSnapshotRef = useRef<string>('');

  // Strictly the 9 whitelisted API keys — never include custom drafts, UI state, or extra fields.
  // headerMediaUrl is only sent for IMAGE-header layouts.
  const buildInput = (): WhatsAppCampaignInput => ({
    name,
    templateName: selectedTemplate?.name || '',
    templateLanguage: selectedTemplate?.language || '',
    headerMediaUrl: selectedTemplate?.header?.format === 'IMAGE' ? headerMediaUrl : undefined,
    headerText,
    bodyValues,
    buttonValues: buttonValues.length ? buttonValues : undefined,
    couponCode,
    audience,
  });

  const isDirty = !isLoading && savedSnapshotRef.current !== snapshotOf(buildInput());

  // Fix 2c: detect when an optional field is cleared in edit mode (backend contract for null-clearing unconfirmed)
  const clearedOptionalFields = useMemo(() => {
    if (!campaignId || isLoading || !savedSnapshotRef.current) return [] as string[];
    try {
      const prev = JSON.parse(savedSnapshotRef.current) as Partial<WhatsAppCampaignInput>;
      const cleared: string[] = [];
      if (prev.headerMediaUrl && !headerMediaUrl) cleared.push('header image');
      if (prev.headerText && !headerText?.trim()) cleared.push('header text');
      if (prev.couponCode && !couponCode) cleared.push('coupon code');
      return cleared;
    } catch {
      return [];
    }
  }, [campaignId, isLoading, headerMediaUrl, headerText, couponCode]);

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

  useEffect(() => {
    if (id) return;
    const saved = readLocal<AutosavedDraft | null>(adminId, 'draft-autosave', null);
    if (saved && (saved.input.name?.trim() || saved.input.templateName)) {
      setRestoreBanner(saved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (id || isLoading || restoreBanner) return;
    const input = buildInput();
    if (!input.name?.trim() && !input.templateName) return;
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

  const fetchStatus = () => {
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
  };

  const fetchLinks = () => {
    setIsLoadingLinks(true);
    setLinksLoadError(false);
    Promise.allSettled([getAdminCollections(), getCategories()])
      .then(([colRes, catRes]) => {
        let failed = false;
        if (colRes.status === 'fulfilled') {
          setCollectionLinkOptions(
            colRes.value
              .filter(c => !!c.slug)
              .map(c => ({ name: c.name, slug: `collections/${String(c.slug).replace(/^\/+/, '')}` }))
          );
        } else {
          setCollectionLinkOptions([]);
          failed = true;
        }
        if (catRes.status === 'fulfilled') {
          setCategoryLinkOptions(
            catRes.value
              .filter(c => !!c.slug)
              .map(c => ({ name: c.name, slug: `category/${String(c.slug).replace(/^\/+/, '')}` }))
          );
        } else {
          setCategoryLinkOptions([]);
          failed = true;
        }
        setLinksLoadError(failed);
      })
      .finally(() => setIsLoadingLinks(false));
  };

  useEffect(() => {
    fetchStatus();
    fetchLinks();
    getAdminCoupons().then(setCoupons).catch(() => setCoupons([]));
    getWhatsAppCampaigns({ limit: 50 })
      .then(({ campaigns: list }) => {
        setExistingCampaigns(list.map(c => ({ id: c.id, name: c.name })));
        const urls = Array.from(new Set(list.map(c => c.headerMediaUrl).filter((u): u is string => !!u)));
        setPreviousHeaderImages(urls.slice(0, 12));
      })
      .catch(() => {
        setExistingCampaigns([]);
        setPreviousHeaderImages([]);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  useEffect(() => {
    if (!campaign || selectedTemplate) return;
    if (templates.length === 0 && !campaign.templateSnapshot) return;
    const match = templates.find(t => t.name === campaign.templateName);
    if (match) {
      setSelectedTemplate(match);
    } else if (campaign.templateSnapshot) {
      setSelectedTemplate(campaign.templateSnapshot);
    }
  }, [campaign, templates, selectedTemplate]);

  const effectiveTemplates = useMemo(() => {
    if (!campaign?.templateSnapshot) return templates;
    const alreadyListed = templates.some(t => t.name === campaign.templateSnapshot!.name);
    return alreadyListed ? templates : [...templates, campaign.templateSnapshot];
  }, [templates, campaign]);

  const defaultBrandImageUrl = useMemo(() => {
    const bannerHttp = (banners || []).find(b => b.desktopImage && /^https?:\/\//i.test(b.desktopImage))?.desktopImage;
    if (bannerHttp) return bannerHttp;
    return `${STOREFRONT_ORIGIN}/allura-logo.png`;
  }, [banners]);

  useEffect(() => {
    if (!isLoading) savedSnapshotRef.current = snapshotOf(buildInput());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading]);

  const handleSelectTemplate = (template: WhatsAppTemplate) => {
    setSelectedTemplate(template);
    setHeaderMediaUrl(undefined);
    setHeaderText(undefined);
    const nextBodyValues = new Array(template.body.variableCount).fill('');
    if (template.body.variableCount > 0) nextBodyValues[0] = '{name}';
    setBodyValues(nextBodyValues);
    setButtonValues([]);
    setCouponCode(undefined);
  };

  const validate = (): string | null => {
    if (!name.trim()) return 'Campaign name is required.';
    if (!selectedTemplate) return 'Choose a message layout.';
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
        removeLocal(adminId, 'draft-autosave');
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!isSaving) void handleSaveDraft();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSaving, name, selectedTemplate, headerMediaUrl, headerText, bodyValues, buttonValues, couponCode, audience, campaignId]);

  // ─── Saved messages (presets, per template) ────────────────────────────
  const presetsBucket = selectedTemplate ? `presets:${selectedTemplate.name}` : '';
  const [presets, setPresets] = useState<PresetEntry[]>([]);
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);

  useEffect(() => {
    if (!presetsBucket) {
      setPresets([]);
      return;
    }
    setPresets(readLocal<PresetEntry[]>(adminId, presetsBucket, []));
  }, [presetsBucket, adminId]);

  const currentPresetValues = (): PresetValues => ({ headerMediaUrl, headerText, bodyValues, buttonValues, couponCode });

  const savePreset = () => {
    if (!presetsBucket) return;
    const presetName = window.prompt('Name this saved message:');
    if (!presetName) return;
    const next = [
      ...presets.filter(p => p.name !== presetName),
      { id: `${Date.now()}`, name: presetName, values: currentPresetValues() },
    ];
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
    const nextName = window.prompt('Rename saved message:', preset.name);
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

  // ─── Local custom version & approval photo handlers ─────────────────────
  const handleSaveCustomDraft = (draft: CustomVersionDraft) => {
    if (!selectedTemplate) return;
    setCustomDraft(draft);
    writeLocal(adminId, `custom-version:${selectedTemplate.name}`, draft);
  };

  const handleResetCustomDraft = () => {
    if (!selectedTemplate) return;
    setCustomDraft(null);
    removeLocal(adminId, `custom-version:${selectedTemplate.name}`);
  };

  const handleApprovalPhotoNoteChange = (note: string | undefined) => {
    if (!selectedTemplate) return;
    setApprovalPhotoNote(note);
    if (note) writeLocal(adminId, `approval-photo:${selectedTemplate.name}`, note);
    else removeLocal(adminId, `approval-photo:${selectedTemplate.name}`);
  };

  const goToField = (fieldId: string) => {
    const el = document.getElementById(fieldId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (el instanceof HTMLElement) el.focus({ preventScroll: true });
  };

  const goToStep = (step: number) => {
    stepRefs.current[step - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    const observer = new IntersectionObserver(
      entries => {
        const visible = entries.filter(e => e.isIntersecting);
        if (visible.length === 0) return;
        const topMost = visible.reduce((a, b) => (a.boundingClientRect.top <= b.boundingClientRect.top ? a : b));
        const idx = stepRefs.current.findIndex(el => el === topMost.target);
        if (idx !== -1) setActiveStep(idx + 1);
      },
      { rootMargin: '-15% 0px -70% 0px', threshold: 0 }
    );
    stepRefs.current.forEach(el => el && observer.observe(el));
    return () => observer.disconnect();
  }, [selectedTemplate]);

  if (notDeployed) {
    return (
      <div className="p-12 text-center">
        <p className="text-sm font-sans text-stone-600 font-semibold">WhatsApp Campaigns isn&apos;t live yet</p>
        <p className="text-xs font-sans text-stone-400 mt-1">
          The backend for this module hasn&apos;t been deployed here. Check back soon.
        </p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="p-12 text-center">
        <p className="text-xs font-sans text-stone-500">Loading campaign…</p>
      </div>
    );
  }

  if (loadError) {
    return <p className="p-12 text-center text-xs font-sans text-rose-600">{loadError}</p>;
  }

  const templateApproved = selectedTemplate?.status?.toUpperCase() === 'APPROVED';
  const canTestOrSend = canCreate && templateApproved;

  const duplicateNameMatch =
    !!name.trim() &&
    existingCampaigns.some(
      c => c.id !== campaignId && c.name.trim().toLowerCase() === name.trim().toLowerCase()
    );

  const hasCustomVersionDiff =
    !!customDraft &&
    !!selectedTemplate &&
    (customDraft.bodyText.trim() !== selectedTemplate.body.text.trim() ||
      (customDraft.headerText || '').trim() !== (selectedTemplate.header?.text || '').trim() ||
      (customDraft.footerText || '').trim() !== (selectedTemplate.footer || '').trim());

  const headerOk = selectedTemplate?.header?.format !== 'IMAGE' || !!headerMediaUrl;
  const headerTextOk =
    selectedTemplate?.header?.format !== 'TEXT' ||
    (selectedTemplate.header?.variableCount ?? 0) === 0 ||
    !!headerText?.trim();
  const firstMissingBodyIdx = selectedTemplate
    ? Array.from({ length: selectedTemplate.body.variableCount }).findIndex((_, i) => !bodyValues[i]?.trim())
    : -1;
  const variablesOk = firstMissingBodyIdx === -1;
  const firstMissingButton = selectedTemplate
    ? (selectedTemplate.buttons || []).find(b => {
        if (b.type === 'URL' && b.dynamic) return !buttonValues.find(v => v.index === b.index)?.value?.trim();
        if (b.type === 'COPY_CODE') return !couponCode;
        return false;
      })
    : undefined;
  const buttonsOk = !firstMissingButton;
  const audienceOk = (audiencePreview?.willReceive ?? 0) > 0;

  const checklist: ChecklistItem[] = [
    { key: 'name', label: 'Campaign name filled', pass: !!name.trim(), fieldId: 'wa-field-name' },
    {
      key: 'template',
      label: 'Message layout approved and supported',
      pass: !!selectedTemplate && templateApproved && selectedTemplate.supported,
      fieldId: 'wa-field-template',
    },
    { key: 'header', label: 'Header image uploaded', pass: headerOk, fieldId: 'wa-field-header-image' },
    ...(selectedTemplate?.header?.format === 'TEXT' && (selectedTemplate.header?.variableCount ?? 0) > 0
      ? [{ key: 'headerText', label: 'Header text filled', pass: headerTextOk, fieldId: 'wa-field-header-text' }]
      : []),
    {
      key: 'variables',
      label: 'All message blanks filled',
      pass: variablesOk,
      fieldId: firstMissingBodyIdx > 0 ? `wa-field-body-${firstMissingBodyIdx}` : 'wa-field-fields',
    },
    {
      key: 'buttons',
      label: 'Button link or coupon selected',
      pass: buttonsOk,
      fieldId:
        firstMissingButton?.type === 'COPY_CODE'
          ? 'wa-field-coupon'
          : firstMissingButton
            ? `wa-field-button-${firstMissingButton.index}`
            : 'wa-field-fields',
    },
    { key: 'audience', label: 'At least 1 customer will receive it', pass: audienceOk, fieldId: 'wa-field-audience' },
  ];
  const nextProblem = checklist.find(item => !item.pass);
  const checklistPassed = !nextProblem;

  // Optional cost estimate for Review card (only when admin set a rate)
  const rawCostRate = readLocal<string>(adminId, 'cost-per-message', '');
  const costRate = Number(rawCostRate);
  const hasCostRate = rawCostRate.trim() !== '' && !Number.isNaN(costRate) && costRate >= 0;
  const estimatedCost =
    hasCostRate && audiencePreview ? audiencePreview.willReceive * costRate : null;

  const previewPane = (
    <div className="space-y-2.5">
      <p className="text-[10px] uppercase font-bold text-stone-500">Message preview</p>
      <p className="text-[11px] text-allura-muted">
        Each customer&apos;s own first name is added automatically. If a customer has no name, it says &lsquo;there&rsquo;.
      </p>
      <WhatsAppSectionBoundary section="live preview">
        <WhatsAppPreview
          template={selectedTemplate}
          headerMediaUrl={selectedTemplate?.header?.format === 'IMAGE' ? headerMediaUrl : undefined}
          headerText={headerText}
          bodyValues={bodyValues}
          buttonValues={buttonValues}
        />
      </WhatsAppSectionBoundary>
    </div>
  );

  return (
    <div className="space-y-5 pb-28 lg:pb-10 overflow-x-hidden">
      <div>
        <h1 className="font-serif text-2xl text-[#561C08]">{campaignId ? 'Edit Campaign' : 'New Campaign'}</h1>
      </div>

      <WhatsAppStatusBar status={status} isLoading={isStatusLoading} hasError={statusError} onRetry={fetchStatus} />

      {restoreBanner && !restoreDismissed && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          <p className="text-xs font-sans text-amber-900">
            Restore your unsaved campaign &ldquo;{restoreBanner.input.name || 'Untitled'}&rdquo; from{' '}
            {new Date(restoreBanner.savedAt).toLocaleString('en-IN')}?
          </p>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="px-3 py-1.5 min-h-[44px] text-xs font-sans font-semibold text-amber-800 hover:underline"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleRestoreDraft}
              className="px-3 py-1.5 min-h-[44px] text-xs font-sans font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg"
            >
              Restore
            </button>
          </div>
        </div>
      )}

      {/* Sticky 4-step progress strip — horizontally scrollable on mobile */}
      <div className="sticky top-16 z-10 -mx-1 px-1 py-2 bg-stone-50/95 backdrop-blur-sm">
        <div className="flex items-center gap-1.5 bg-white border border-stone-200 rounded-xl p-1.5 overflow-x-auto shadow-xs">
          {[
            { step: 1, label: 'Choose message' },
            { step: 2, label: 'Write message' },
            { step: 3, label: 'Choose customers' },
            { step: 4, label: 'Review and send' },
          ].map(({ step, label }) => (
            <button
              key={step}
              type="button"
              onClick={() => goToStep(step)}
              className={`shrink-0 sm:flex-1 flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] rounded-lg text-xs font-sans font-semibold whitespace-nowrap transition-colors ${
                activeStep === step ? 'bg-[#561C08] text-white' : 'text-stone-600 hover:bg-stone-50'
              }`}
            >
              <span>{step}.</span>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          {/* STEP 1: Choose message */}
          <div
            ref={el => {
              stepRefs.current[0] = el;
            }}
            className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
          >
            <p className="text-xs font-sans font-bold text-[#561C08]">1. Choose message</p>
            <div>
              <label htmlFor="wa-field-name" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
                Campaign name *
              </label>
              <input
                id="wa-field-name"
                type="text"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                onBlur={() => {
                  const trimmed = name.trim();
                  if (trimmed !== name) setName(trimmed);
                }}
                style={{ fontSize: 16 }}
                className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
              />
              {duplicateNameMatch && (
                <p className="text-[11px] text-amber-700 mt-1">
                  Another campaign already has this name. Consider a more specific name so it&apos;s easy to tell apart.
                </p>
              )}
            </div>

            <div id="wa-field-template">
              <WhatsAppSectionBoundary section="template picker">
                <TemplatePicker
                  templates={effectiveTemplates}
                  selectedName={selectedTemplate?.name || ''}
                  onSelect={handleSelectTemplate}
                  onRefresh={() => fetchTemplates(true)}
                  isLoading={isTemplatesLoading}
                  isRefreshing={isRefreshingTemplates}
                />
              </WhatsAppSectionBoundary>
            </div>
          </div>

          {/* STEP 2: Write message */}
          <div
            ref={el => {
              stepRefs.current[1] = el;
            }}
            className="space-y-5"
          >
            {selectedTemplate && (
              <div id="wa-field-fields" className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-sans font-bold text-[#561C08]">2. Write message</p>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setPresetMenuOpen(o => !o)}
                      className="px-3 py-2 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50"
                    >
                      My saved messages{presets.length > 0 ? ` (${presets.length})` : ''}
                    </button>
                    {presetMenuOpen && (
                      <div className="absolute right-0 z-20 mt-1 w-64 bg-white border border-stone-200 rounded-xl shadow-lg py-1 text-xs font-sans">
                        <button
                          type="button"
                          onClick={() => {
                            savePreset();
                            setPresetMenuOpen(false);
                          }}
                          className="w-full text-left px-3 py-2.5 hover:bg-stone-50 font-semibold text-[#561C08]"
                        >
                          + Save this message
                        </button>
                        {presets.length > 0 && <div className="border-t border-stone-100 my-1" />}
                        {presets.length === 0 && (
                          <p className="px-3 py-2 text-stone-400">No saved messages yet.</p>
                        )}
                        {presets.map(preset => (
                          <div key={preset.id} className="flex items-center justify-between px-3 py-2 hover:bg-stone-50 gap-2">
                            <button
                              type="button"
                              onClick={() => loadPreset(preset)}
                              className="flex-1 text-left truncate"
                              title="Use this message"
                            >
                              {preset.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => renamePreset(preset)}
                              className="text-stone-500 hover:underline text-[11px] shrink-0"
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => deletePreset(preset)}
                              className="text-rose-600 hover:underline text-[11px] shrink-0"
                            >
                              Delete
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
                  defaultBrandImageUrl={defaultBrandImageUrl}
                  approvalPhotoNote={approvalPhotoNote}
                  onApprovalPhotoNoteChange={handleApprovalPhotoNoteChange}
                  headerText={headerText}
                  onHeaderTextChange={setHeaderText}
                  bodyValues={bodyValues}
                  onBodyValuesChange={setBodyValues}
                  buttonValues={buttonValues}
                  onButtonValuesChange={setButtonValues}
                  couponCode={couponCode}
                  onCouponCodeChange={setCouponCode}
                  coupons={coupons}
                  collectionLinkOptions={collectionLinkOptions}
                  categoryLinkOptions={categoryLinkOptions}
                  isLoadingLinks={isLoadingLinks}
                  linksLoadError={linksLoadError}
                  onRetryLinks={fetchLinks}
                  previousHeaderImages={previousHeaderImages}
                  fieldErrors={fieldErrors}
                  storefrontOrigin={STOREFRONT_ORIGIN}
                />

                {/* Customize this message (local draft + Meta approval request) */}
                <div className="pt-4 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-sans font-semibold text-stone-800">Customize this message</p>
                      {hasCustomVersionDiff && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                          Custom version, not approved
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-allura-muted mt-0.5">
                      Draft wording changes locally and copy an approval request for Meta.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditorOpen(true)}
                    className="px-3.5 py-2 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50"
                  >
                    Edit message text
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mobile collapsible preview */}
          <div ref={mobilePreviewRef} className="lg:hidden">
            <button
              type="button"
              onClick={() => setMobilePreviewOpen(o => !o)}
              className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 bg-white border border-stone-200 rounded-xl text-xs font-sans font-semibold text-stone-700"
            >
              <span>Preview</span>
              <span>{mobilePreviewOpen ? 'Hide' : 'Show'}</span>
            </button>
            {mobilePreviewOpen && <div className="mt-3">{previewPane}</div>}
          </div>

          {/* STEP 3: Choose customers */}
          <div
            ref={el => {
              stepRefs.current[2] = el;
            }}
            id="wa-field-audience"
            className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 shadow-xs"
          >
            <p className="text-xs font-sans font-bold text-[#561C08] mb-3">3. Choose customers</p>
            <WhatsAppSectionBoundary section="audience card">
              <AudienceSelector
                audience={audience}
                onChange={setAudience}
                dailyLimit={status?.dailyLimit ?? 0}
                sentInLast24Hours={status?.sentInLast24Hours ?? 0}
                onPreviewChange={setAudiencePreview}
              />
            </WhatsAppSectionBoundary>
          </div>

          {/* STEP 4: Review and send */}
          <div
            ref={el => {
              stepRefs.current[3] = el;
            }}
            className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-sans font-bold text-[#561C08]">4. Review and send</p>
              {nextProblem?.fieldId && (
                <button
                  type="button"
                  onClick={() => goToField(nextProblem.fieldId!)}
                  className="px-3 py-1.5 min-h-[36px] text-xs font-sans font-semibold bg-amber-50 text-amber-900 border border-amber-200 rounded-lg hover:bg-amber-100"
                >
                  Next problem
                </button>
              )}
            </div>

            {hasCustomVersionDiff && (
              <p className="text-xs font-sans text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                This campaign will send the approved text, not your custom version.
              </p>
            )}

            <ul className="space-y-2">
              {checklist.map(item => (
                <li key={item.key} className="flex items-center justify-between gap-2 text-xs font-sans">
                  <span className={item.pass ? 'text-stone-600' : 'text-stone-900 font-medium'}>
                    {item.pass ? 'Ready: ' : 'Needs attention: '}
                    {item.label}
                  </span>
                  {!item.pass && item.fieldId && (
                    <button
                      type="button"
                      onClick={() => goToField(item.fieldId!)}
                      className="text-xs font-semibold text-[#561C08] hover:underline shrink-0 min-h-[32px] px-1"
                    >
                      Go to field
                    </button>
                  )}
                </li>
              ))}
            </ul>

            {/* Final Review summary card */}
            <div className="pt-3 border-t border-stone-100 space-y-2 text-xs font-sans">
              <p className="text-[10px] uppercase font-bold text-stone-500">Campaign summary</p>
              <div className="grid sm:grid-cols-2 gap-2 bg-stone-50 border border-stone-200 rounded-xl p-3.5">
                <div>
                  <span className="text-stone-400 block text-[10px] uppercase font-bold">Campaign</span>
                  <span className="text-stone-800 font-semibold">{name.trim() || 'Untitled'}</span>
                </div>
                <div>
                  <span className="text-stone-400 block text-[10px] uppercase font-bold">Layout</span>
                  <span className="text-stone-800 font-semibold">{selectedTemplate?.name || 'Not selected'}</span>
                </div>
                <div>
                  <span className="text-stone-400 block text-[10px] uppercase font-bold">Customers receiving</span>
                  <span className="text-stone-800 font-semibold">
                    {audiencePreview ? `${audiencePreview.willReceive.toLocaleString('en-IN')} customers` : 'Calculating…'}
                  </span>
                </div>
                {estimatedCost != null && (
                  <div>
                    <span className="text-stone-400 block text-[10px] uppercase font-bold">Estimated cost</span>
                    <span className="text-stone-800 font-semibold">₹{estimatedCost.toLocaleString('en-IN')}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {clearedOptionalFields.length > 0 && (
            <p
              role="status"
              className="text-xs font-sans text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5"
            >
              Clearing this field ({clearedOptionalFields.join(', ')}) can&apos;t be saved yet; remove it by creating a new copy.
            </p>
          )}
          {formError && <p className="text-xs font-sans text-rose-600">{formError}</p>}
        </div>

        {/* Desktop: sticky preview sidebar */}
        <div className="hidden lg:block">
          <div className="sticky top-5 bg-white border border-stone-200 rounded-2xl p-5 shadow-xs">
            {previewPane}
          </div>
        </div>
      </div>

      {/* Floating mobile Preview button */}
      <button
        type="button"
        onClick={() => {
          setMobilePreviewOpen(true);
          mobilePreviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }}
        className="lg:hidden fixed bottom-20 right-4 z-20 px-4 py-2.5 min-h-[44px] rounded-full bg-white border border-stone-300 shadow-md text-xs font-sans font-semibold text-[#561C08]"
      >
        Preview
      </button>

      {/* Action bar — sticky at the bottom on mobile */}
      <div className="lg:static fixed bottom-0 left-0 right-0 lg:bottom-auto bg-white border-t lg:border-t-0 lg:border border-stone-200 lg:rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-end gap-2.5 shadow-[0_-4px_12px_rgba(0,0,0,0.04)] lg:shadow-xs z-10">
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
          title="Shortcut: Ctrl+S or Cmd+S"
          className="px-4 py-2.5 min-h-[44px] text-xs font-sans font-semibold border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-50 disabled:opacity-50"
        >
          {isSaving ? 'Saving…' : 'Save draft (Ctrl/Cmd+S)'}
        </button>
        {hasCustomVersionDiff && (
          <span className="text-[11px] text-amber-800 font-sans mr-auto">
            This campaign will send the approved text, not your custom version.
          </span>
        )}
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

      {editorOpen && selectedTemplate && (
        <WhatsAppSectionBoundary section="customize-message editor">
          <TemplateLayoutEditor
            key={`custom-version-${selectedTemplate.name}`}
            open={editorOpen}
            onClose={() => setEditorOpen(false)}
            template={selectedTemplate}
            sampleBodyValues={bodyValues}
            sampleHeaderText={headerText}
            sampleHeaderMediaUrl={headerMediaUrl}
            initialCustomDraft={customDraft}
            onSaveCustomDraft={handleSaveCustomDraft}
            onResetCustomDraft={handleResetCustomDraft}
            approvalPhotoNote={approvalPhotoNote}
          />
        </WhatsAppSectionBoundary>
      )}

      {campaignId && (
        <TestSendDialog
          open={testOpen}
          onClose={() => setTestOpen(false)}
          campaignId={campaignId}
          defaultName=""
          onSuccess={msg => showToast(msg, 'success')}
        />
      )}
      {campaignId && campaign && (
        <SendDialog
          open={sendOpen}
          onClose={() => setSendOpen(false)}
          campaign={campaign}
          previousWillReceive={audiencePreview?.willReceive}
          dailyLimit={status?.dailyLimit}
          sentInLast24Hours={status?.sentInLast24Hours}
          onSent={c => {
            setCampaign(c);
            navigate(`/admin/whatsapp-campaigns/${c.id}`);
          }}
        />
      )}
    </div>
  );
};
