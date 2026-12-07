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

/** The module isn't deployed on this environment yet — endpoints 404 until then */
export const isNotDeployed = (error: any): boolean => error?.response?.status === 404;

const mapCampaign = (raw: any): WhatsAppCampaign => ({
  id: raw?.id || raw?._id || '',
  name: raw?.name || '',
  templateName: raw?.templateName || '',
  templateLanguage: raw?.templateLanguage || '',
  headerMediaUrl: raw?.headerMediaUrl ?? null,
  headerText: raw?.headerText ?? null,
  bodyValues: Array.isArray(raw?.bodyValues) ? raw.bodyValues : [],
  buttonValues: Array.isArray(raw?.buttonValues) ? raw.buttonValues : undefined,
  couponCode: raw?.couponCode ?? null,
  audience: raw?.audience || { type: 'ALL' },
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
  preview: raw?.preview,
  createdAt: raw?.createdAt,
  updatedAt: raw?.updatedAt,
});

const cleanParams = (params?: Record<string, any>) =>
  Object.fromEntries(Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== ''));

/** Drops `undefined` values so PATCH only sends fields that actually changed */
const omitUndefined = <T extends Record<string, any>>(obj: T): Partial<T> =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;

/** GET /admin/whatsapp-marketing/status */
export const getWhatsAppStatus = async (): Promise<WhatsAppMarketingStatus> => {
  const response = await adminApi.get('/admin/whatsapp-marketing/status');
  const data = unwrap(response) || {};
  return {
    enabled: !!data.enabled,
    whatsappConfigured: !!data.whatsappConfigured,
    templatesConfigured: !!data.templatesConfigured,
    dailyLimit: Number(data.dailyLimit ?? 0),
    sentInLast24Hours: Number(data.sentInLast24Hours ?? 0),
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
  const campaigns = (Array.isArray(list) ? list : []).map(mapCampaign);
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
  return mapCampaign(unwrap(response));
};

/** POST /admin/whatsapp-marketing/campaigns */
export const createWhatsAppCampaign = async (input: WhatsAppCampaignInput): Promise<WhatsAppCampaign> => {
  const response = await adminApi.post('/admin/whatsapp-marketing/campaigns', omitUndefined(input));
  return mapCampaign(unwrap(response));
};

/** PATCH /admin/whatsapp-marketing/campaigns/{id} — DRAFT only; send only changed fields */
export const updateWhatsAppCampaign = async (
  id: string,
  updates: Partial<WhatsAppCampaignInput>
): Promise<WhatsAppCampaign> => {
  const response = await adminApi.patch(`/admin/whatsapp-marketing/campaigns/${id}`, omitUndefined(updates));
  return mapCampaign(unwrap(response));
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
  return mapCampaign(unwrap(response));
};

/** POST /admin/whatsapp-marketing/campaigns/{id}/cancel */
export const cancelWhatsAppCampaign = async (id: string): Promise<WhatsAppCampaign> => {
  const response = await adminApi.post(`/admin/whatsapp-marketing/campaigns/${id}/cancel`);
  return mapCampaign(unwrap(response));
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

/** POST /admin/whatsapp-marketing/audience-preview */
export const previewWhatsAppAudience = async (audience: WhatsAppAudience): Promise<WhatsAppAudiencePreview> => {
  const response = await adminApi.post('/admin/whatsapp-marketing/audience-preview', { audience });
  const data = unwrap(response) || {};
  return {
    willReceive: Number(data.willReceive ?? 0),
    noPhone: Number(data.noPhone ?? 0),
    optedOutByReply: Number(data.optedOutByReply ?? 0),
    duplicatePhone: Number(data.duplicatePhone ?? 0),
  };
};

/** POST /admin/uploads/image (folder: "whatsapp-campaigns") -> data.url, reusing the shared uploader */
export const uploadWhatsAppCampaignImage = (file: File, onProgress?: (percent: number) => void) =>
  uploadImage(file, 'whatsapp-campaigns', onProgress);
