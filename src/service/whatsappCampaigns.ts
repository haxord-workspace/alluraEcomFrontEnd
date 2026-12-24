import adminApi from './adminApi';
import { getBackendErrorMessage, getBackendFieldErrors } from '../utils/apiResponse';
import { uploadImage } from './uploadService';
import type {
  WhatsAppMarketingStatus,
  WhatsAppTemplate,
  WhatsAppCampaign,
  WhatsAppCampaignInput,
  WhatsAppCampaignList,
  WhatsAppCampaignListParams,
  WhatsAppRecipientList,
  WhatsAppAudience,
  WhatsAppAudiencePreview,
  WhatsAppCampaignPreview,
  WhatsAppCampaignPreviewButton,
} from '../types/whatsappCampaign';

// -----------------------------------------------------------------------------
// WhatsApp Marketing Campaigns — admin API
// Response envelope: { success, message, data, meta? }
// Error envelope:     { success:false, message, error:{ code, details?:[{path,message}] } }
// -----------------------------------------------------------------------------

const unwrap = (response: any) => response?.data?.data ?? response?.data;

export const whatsappCampaignErrorMessage = (error: any, fallback: string): string =>
  getBackendErrorMessage(error, fallback);

/** Maps VALIDATION_ERROR details[].path -> details[].message, for inline field errors */
export const whatsappCampaignFieldErrors = (error: any): Record<string, string> =>
  getBackendFieldErrors(error);

export const whatsappCampaignErrorCode = (error: any): string | undefined =>
  error?.response?.data?.error?.code;

/**
 * The module isn't deployed on this environment yet — a true 404 with no error code (a missing
 * route). A known business 404 (CAMPAIGN_NOT_FOUND / TEMPLATE_NOT_FOUND) always carries a code,
 * so it's never mistaken for "not deployed".
 */
export const isNotDeployed = (error: any): boolean =>
  error?.response?.status === 404 && !whatsappCampaignErrorCode(error);

/** The four "someone else changed this campaign's status" conflicts — same handling for all. */
const CAMPAIGN_STATE_CONFLICT_CODES = new Set([
  'CAMPAIGN_NOT_EDITABLE',
  'CAMPAIGN_ALREADY_LAUNCHED',
  'CAMPAIGN_NOT_CANCELLABLE',
  'CAMPAIGN_NOT_DELETABLE',
]);
export const isCampaignStateConflict = (error: any): boolean =>
  CAMPAIGN_STATE_CONFLICT_CODES.has(whatsappCampaignErrorCode(error) || '');

/**
 * One shared mapping from the server's error.code to the friendly text this module shows,
 * falling back to the server's own `message` for anything not special-cased below.
 */
export const whatsappCampaignDisplayMessage = (error: any, fallback: string): string => {
  const status = error?.response?.status;
  const code = whatsappCampaignErrorCode(error);
  if (status === 403) return 'Your role needs Push / Email alerts permission.';
  if (code === 'TEMPLATE_NOT_MARKETING' || code === 'TEMPLATE_NOT_SUPPORTED') {
    return 'This template can\'t be used for a marketing campaign. Please pick another template.';
  }
  if (code === 'TEMPLATE_NOT_FOUND') {
    return 'This template was removed or renamed in WhatsApp Manager.';
  }
  if (code === 'TEMPLATE_NOT_APPROVED') {
    return 'Waiting for Meta approval.';
  }
  if (isCampaignStateConflict(error)) {
    return "This campaign's status changed.";
  }
  if (code === 'CAMPAIGN_NOT_FOUND') {
    return 'This campaign no longer exists.';
  }
  if (code === 'WHATSAPP_MARKETING_DISABLED' || code === 'WHATSAPP_NOT_CONFIGURED') {
    return "WhatsApp isn't set up for this store yet. Please contact support.";
  }
  if (code === 'WHATSAPP_SEND_FAILED') {
    return "Couldn't send this message right now. Please try again.";
  }
  if (code === 'VALIDATION_ERROR') {
    return 'Please check the highlighted fields and try again.';
  }
  if (code === 'EMPTY_AUDIENCE') {
    return 'No customers can receive this yet.';
  }
  const message = whatsappCampaignErrorMessage(error, fallback);
  // Avoid leaking raw API error codes or HTTP numbers to admins.
  if (/\b(VALIDATION_ERROR|WHATSAPP_[A-Z_]+|HTTP\s*\d{3}|\bstatus code \d{3})\b/i.test(message)) {
    return fallback;
  }
  return message;
};

/** "2026-12-07T00:00:00.000Z" -> "2026-12-07"; already-short values pass through unchanged. */
const toDateOnly = (value?: string | null): string | undefined => {
  if (!value) return undefined;
  const s = String(value);
  return s.length >= 10 ? s.slice(0, 10) : s;
};

/**
 * Never renders a raw server object: strings/numbers pass through as-is; a WhatsApp-style
 * component object ({ type, text } or { type, url }) is unwrapped to its text/url/value; anything
 * else (including null/undefined) becomes ''. Used everywhere a preview-ish field is placed in
 * JSX, so a shape change on the server (object instead of plain string) can never throw
 * React error #31 — it just renders as text (or empty) instead of crashing.
 */
export const toDisplayText = (value: unknown): string => {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'object') {
    const v = value as Record<string, unknown>;
    if (typeof v.text === 'string') return v.text;
    if (typeof v.url === 'string') return v.url;
    if (typeof v.value === 'string') return v.value;
  }
  return '';
};

const normalizeCampaignPreviewButtons = (rawButtons: unknown): WhatsAppCampaignPreviewButton[] => {
  if (!Array.isArray(rawButtons)) return [];
  return rawButtons.map((b: any) => ({
    type: typeof b?.type === 'string' ? b.type : 'URL',
    text: toDisplayText(b?.text),
    ...(b?.url ? { url: toDisplayText(b.url) } : {}),
  }));
};

/** kind is always derived from templateSnapshot.header.format — never trusted from a raw preview payload. */
const campaignPreviewHeaderKind = (snapshot: WhatsAppTemplate | null | undefined): 'IMAGE' | 'TEXT' | 'NONE' => {
  const format = snapshot?.header?.format;
  return format === 'IMAGE' ? 'IMAGE' : format === 'TEXT' ? 'TEXT' : 'NONE';
};

/**
 * Fills {{n}} with the saved values against the server's templateSnapshot, so the report page
 * (and any campaign whose `preview` the server omitted) has something real to render instead of
 * guessing. This never substitutes `{name}` — that placeholder is left as-is; only the live editor
 * preview (WhatsAppPreview.tsx) swaps it for a sample name, since that one is explicitly a preview.
 */
const buildPreviewFromSnapshot = (
  snapshot: WhatsAppTemplate | null | undefined,
  bodyValues: string[],
  headerMediaUrl?: string | null,
  headerText?: string | null
): WhatsAppCampaignPreview | undefined => {
  if (!snapshot?.body?.text) return undefined;
  let body = snapshot.body.text;
  (bodyValues || []).forEach((value, i) => {
    body = body.split(`{{${i + 1}}}`).join(value ?? '');
  });
  const kind = campaignPreviewHeaderKind(snapshot);
  const header: WhatsAppCampaignPreview['header'] =
    kind === 'IMAGE'
      ? { kind, imageUrl: headerMediaUrl || undefined }
      : kind === 'TEXT'
        ? { kind, text: headerText || toDisplayText(snapshot.header?.text) || undefined }
        : { kind: 'NONE' };
  return {
    header,
    body: toDisplayText(body),
    footer: toDisplayText(snapshot.footer),
    buttons: normalizeCampaignPreviewButtons(snapshot.buttons),
  };
};

/**
 * Normalizes a raw campaign (list row or detail) into a fully-typed, crash-safe shape:
 * stats default to 0, buttons/bodyValues default to [], nullable dates stay null (never thrown
 * into `new Date()` unchecked), `audience.signedUpAfter` is sliced to YYYY-MM-DD for date inputs,
 * and `preview` is built client-side from `templateSnapshot` whenever the server didn't send one.
 * Used by every campaign-returning call (list, detail, create, update, send, cancel) so the report
 * page and the edit form always see the same shape.
 */
export const normalizeCampaign = (raw: any): WhatsAppCampaign => {
  const templateSnapshot: WhatsAppTemplate | null = raw?.templateSnapshot || null;
  const bodyValues = Array.isArray(raw?.bodyValues) ? raw.bodyValues : [];
  const headerMediaUrl = raw?.headerMediaUrl ?? null;
  const headerText = raw?.headerText ?? null;

  // kind is ALWAYS derived from templateSnapshot.header.format, never trusted raw from the
  // server's preview payload — the snapshot is the one source of truth for what kind of header
  // this template has (IMAGE/TEXT/NONE).
  const headerKind = campaignPreviewHeaderKind(templateSnapshot);

  const rawPreview = raw?.preview && typeof raw.preview === 'object' ? raw.preview : null;
  const preview: WhatsAppCampaignPreview | undefined = rawPreview
    ? {
      header:
        headerKind === 'IMAGE'
          ? { kind: headerKind, imageUrl: headerMediaUrl || toDisplayText(rawPreview.header) || undefined }
          : headerKind === 'TEXT'
            ? { kind: headerKind, text: toDisplayText(rawPreview.header) || undefined }
            : { kind: 'NONE' },
      body: toDisplayText(rawPreview.body),
      footer: toDisplayText(rawPreview.footer),
      buttons: normalizeCampaignPreviewButtons(rawPreview.buttons),
    }
    : buildPreviewFromSnapshot(templateSnapshot, bodyValues, headerMediaUrl, headerText);

  return {
    id: raw?.id || raw?._id || '',
    name: raw?.name || '',
    templateName: raw?.templateName || templateSnapshot?.name || '',
    templateLanguage: raw?.templateLanguage || templateSnapshot?.language || '',
    templateSnapshot,
    headerMediaUrl,
    headerText,
    bodyValues,
    buttonValues: Array.isArray(raw?.buttonValues) ? raw.buttonValues : [],
    couponCode: raw?.couponCode ?? null,
    audience: {
      type: raw?.audience?.type || 'ALL',
      inactiveDays: raw?.audience?.inactiveDays,
      signedUpAfter: toDateOnly(raw?.audience?.signedUpAfter),
    },
    status: String(raw?.status || 'DRAFT').toUpperCase() as WhatsAppCampaign['status'],
    scheduledAt: raw?.scheduledAt ?? null,
    pausedUntil: raw?.pausedUntil ?? null,
    lastError: raw?.lastError ?? null,
    stats: {
      total: Number(raw?.stats?.total ?? 0),
      sent: Number(raw?.stats?.sent ?? 0),
      delivered: Number(raw?.stats?.delivered ?? 0),
      read: Number(raw?.stats?.read ?? 0),
      failed: Number(raw?.stats?.failed ?? 0),
      pending: raw?.stats?.pending != null ? Number(raw.stats.pending) : undefined,
    },
    preview,
    createdAt: raw?.createdAt,
    updatedAt: raw?.updatedAt,
  };
};

const cleanParams = (params?: Record<string, any>) =>
  Object.fromEntries(Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== ''));

/** Drops `undefined` values so PATCH only sends fields that actually changed */
const omitUndefined = <T extends Record<string, any>>(obj: T): Partial<T> =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;

/** A field the server didn't send at all is treated as "ok" — only an explicit `false` blocks. */
const notExplicitlyFalse = (value: unknown): boolean => value !== false;

/** GET /admin/whatsapp-marketing/status */
export const getWhatsAppStatus = async (): Promise<WhatsAppMarketingStatus> => {
  const response = await adminApi.get('/admin/whatsapp-marketing/status');
  const data = unwrap(response) || {};
  return {
    enabled: notExplicitlyFalse(data.enabled),
    whatsappConfigured: notExplicitlyFalse(data.whatsappConfigured),
    templatesConfigured: notExplicitlyFalse(data.templatesConfigured),
    dailyLimit: Number(data.dailyLimit ?? 0),
    sentInLast24Hours: Number(data.sentInLast24Hours ?? 0),
    ratePerSecond: data.ratePerSecond != null ? Number(data.ratePerSecond) : undefined,
  };
};

/** GET /admin/whatsapp-marketing/templates (?refresh=true pulls fresh from Meta) */
export const getWhatsAppTemplates = async (refresh = false): Promise<WhatsAppTemplate[]> => {
  const response = await adminApi.get('/admin/whatsapp-marketing/templates', {
    params: refresh ? { refresh: true } : undefined,
  });
  const data = unwrap(response);
  const list = Array.isArray(data) ? data : data?.templates || [];
  return Array.isArray(list) ? list : [];
};

/** GET /admin/whatsapp-marketing/campaigns */
export const getWhatsAppCampaigns = async (
  params: WhatsAppCampaignListParams = {}
): Promise<WhatsAppCampaignList> => {
  const limit = params.limit ?? 20;
  const page = params.page ?? 1;
  const response = await adminApi.get('/admin/whatsapp-marketing/campaigns', {
    params: cleanParams({ ...params, limit, page }),
  });
  const data = unwrap(response);
  const list = Array.isArray(data) ? data : data?.campaigns || data?.items || [];
  const campaigns = (Array.isArray(list) ? list : []).map(normalizeCampaign);
  const meta = response?.data?.meta || data?.meta || {};
  return {
    campaigns,
    meta: {
      total: typeof meta.total === 'number' ? meta.total : campaigns.length,
      page: meta.page ?? page,
      limit: meta.limit ?? limit,
      totalPages: meta.totalPages ?? Math.max(1, Math.ceil((meta.total ?? campaigns.length) / (meta.limit ?? limit))),
    },
  };
};

/** GET /admin/whatsapp-marketing/campaigns/{id} */
export const getWhatsAppCampaign = async (id: string): Promise<WhatsAppCampaign> => {
  const response = await adminApi.get(`/admin/whatsapp-marketing/campaigns/${id}`);
  return normalizeCampaign(unwrap(response));
};

/** POST /admin/whatsapp-marketing/campaigns */
export const createWhatsAppCampaign = async (input: WhatsAppCampaignInput): Promise<WhatsAppCampaign> => {
  const response = await adminApi.post('/admin/whatsapp-marketing/campaigns', omitUndefined(input));
  return normalizeCampaign(unwrap(response));
};

/** Duplicates a campaign as a new DRAFT via POST /campaigns, reusing its content and audience. */
export const duplicateWhatsAppCampaign = async (source: WhatsAppCampaign): Promise<WhatsAppCampaign> =>
  createWhatsAppCampaign({
    name: `${source.name} (copy)`,
    templateName: source.templateName,
    templateLanguage: source.templateLanguage,
    headerMediaUrl: source.headerMediaUrl || undefined,
    headerText: source.headerText || undefined,
    bodyValues: source.bodyValues,
    buttonValues: source.buttonValues.length ? source.buttonValues : undefined,
    couponCode: source.couponCode || undefined,
    audience: source.audience,
  });

/** PATCH /admin/whatsapp-marketing/campaigns/{id} — DRAFT only; send only changed fields */
export const updateWhatsAppCampaign = async (
  id: string,
  updates: Partial<WhatsAppCampaignInput>
): Promise<WhatsAppCampaign> => {
  const response = await adminApi.patch(`/admin/whatsapp-marketing/campaigns/${id}`, omitUndefined(updates));
  return normalizeCampaign(unwrap(response));
};

/** DELETE /admin/whatsapp-marketing/campaigns/{id} — DRAFT, CANCELLED or FAILED only */
export const deleteWhatsAppCampaign = async (id: string): Promise<void> => {
  await adminApi.delete(`/admin/whatsapp-marketing/campaigns/${id}`);
};

/** POST /admin/whatsapp-marketing/campaigns/{id}/test */
export const testWhatsAppCampaign = async (id: string, phone: string, name: string): Promise<void> => {
  await adminApi.post(`/admin/whatsapp-marketing/campaigns/${id}/test`, { phone, name });
};

/** POST /admin/whatsapp-marketing/campaigns/{id}/send — {} now, or { scheduledAt } to schedule */
export const sendWhatsAppCampaign = async (id: string, scheduledAt?: string): Promise<WhatsAppCampaign> => {
  const response = await adminApi.post(
    `/admin/whatsapp-marketing/campaigns/${id}/send`,
    scheduledAt ? { scheduledAt } : {}
  );
  return normalizeCampaign(unwrap(response));
};

/** POST /admin/whatsapp-marketing/campaigns/{id}/cancel */
export const cancelWhatsAppCampaign = async (id: string): Promise<WhatsAppCampaign> => {
  const response = await adminApi.post(`/admin/whatsapp-marketing/campaigns/${id}/cancel`);
  return normalizeCampaign(unwrap(response));
};

export interface WhatsAppRecipientListParams {
  page?: number;
  limit?: number;
  status?: string;
}

/** GET /admin/whatsapp-marketing/campaigns/{id}/recipients */
export const getWhatsAppRecipients = async (
  id: string,
  params: WhatsAppRecipientListParams = {}
): Promise<WhatsAppRecipientList> => {
  const limit = params.limit ?? 50;
  const page = params.page ?? 1;
  const response = await adminApi.get(`/admin/whatsapp-marketing/campaigns/${id}/recipients`, {
    params: cleanParams({ ...params, limit, page }),
  });
  const data = unwrap(response);
  const list = Array.isArray(data) ? data : data?.recipients || data?.items || [];
  const recipients = Array.isArray(list) ? list : [];
  const meta = response?.data?.meta || data?.meta || {};
  return {
    recipients,
    meta: {
      total: typeof meta.total === 'number' ? meta.total : recipients.length,
      page: meta.page ?? page,
      limit: meta.limit ?? limit,
      totalPages: meta.totalPages ?? Math.max(1, Math.ceil((meta.total ?? recipients.length) / (meta.limit ?? limit))),
    },
  };
};

export interface WhatsAppAudiencePreviewDebug {
  preview: WhatsAppAudiencePreview;
  requestBody: { audience: WhatsAppAudience };
  httpStatus: number;
  rawResponse: unknown;
}

/** POST /admin/whatsapp-marketing/audience-preview (with debug envelope metadata for Super Admin) */
export const previewWhatsAppAudienceWithDebug = async (
  audience: WhatsAppAudience
): Promise<WhatsAppAudiencePreviewDebug> => {
  const requestBody = { audience };
  const response = await adminApi.post('/admin/whatsapp-marketing/audience-preview', requestBody);
  const data = unwrap(response) || {};
  const preview: WhatsAppAudiencePreview = {
    willReceive: Number(data.willReceive ?? 0),
    noPhone: Number(data.noPhone ?? 0),
    optedOutByReply: Number(data.optedOutByReply ?? 0),
    duplicatePhone: Number(data.duplicatePhone ?? 0),
    unsupportedCountry: data.unsupportedCountry != null ? Number(data.unsupportedCountry) : undefined,
    matched: data.matched != null ? Number(data.matched) : undefined,
    // notOptedIn isn't live on every dev deploy yet — missing/undefined means 0, never a crash.
    notOptedIn: data.notOptedIn != null ? Number(data.notOptedIn) : undefined,
  };
  return {
    preview,
    requestBody,
    httpStatus: response.status,
    rawResponse: response.data,
  };
};

/** POST /admin/whatsapp-marketing/audience-preview */
export const previewWhatsAppAudience = async (
  audience: WhatsAppAudience
): Promise<WhatsAppAudiencePreview> => {
  const { preview } = await previewWhatsAppAudienceWithDebug(audience);
  return preview;
};

/** POST /admin/uploads/image (folder: "whatsapp-campaigns") -> data.url, reusing the shared uploader */
export const uploadWhatsAppCampaignImage = (file: File, onProgress?: (percent: number) => void) =>
  uploadImage(file, 'whatsapp-campaigns', onProgress);
