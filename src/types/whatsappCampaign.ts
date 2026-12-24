// -----------------------------------------------------------------------------
// WhatsApp Marketing Campaigns — admin-only module.
// Endpoints (not yet live on dev; 404 until the backend is deployed):
//   GET    /admin/whatsapp-marketing/status
//   GET    /admin/whatsapp-marketing/templates
//   GET    /admin/whatsapp-marketing/campaigns
//   POST   /admin/whatsapp-marketing/campaigns
//   GET    /admin/whatsapp-marketing/campaigns/{id}
//   PATCH  /admin/whatsapp-marketing/campaigns/{id}
//   DELETE /admin/whatsapp-marketing/campaigns/{id}
//   POST   /admin/whatsapp-marketing/campaigns/{id}/test
//   POST   /admin/whatsapp-marketing/campaigns/{id}/send
//   POST   /admin/whatsapp-marketing/campaigns/{id}/cancel
//   GET    /admin/whatsapp-marketing/campaigns/{id}/recipients
//   POST   /admin/whatsapp-marketing/audience-preview
// -----------------------------------------------------------------------------

export type WhatsAppCampaignStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'SENDING'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'FAILED';

export type WhatsAppTemplateApprovalStatus = 'APPROVED' | 'PENDING' | 'REJECTED' | string;

export interface WhatsAppMarketingStatus {
  enabled: boolean;
  whatsappConfigured: boolean;
  templatesConfigured: boolean;
  dailyLimit: number;
  sentInLast24Hours: number;
  ratePerSecond?: number;
}

export interface WhatsAppTemplateHeader {
  format: 'IMAGE' | 'TEXT' | 'NONE' | string;
  /** Only meaningful for format TEXT */
  variableCount?: number;
  /** Static header text, shown read-only when variableCount is 0 */
  text?: string;
}

export interface WhatsAppTemplateBody {
  text: string;
  variableCount: number;
}

export interface WhatsAppTemplateButton {
  index: number;
  type: 'URL' | 'COPY_CODE' | 'QUICK_REPLY' | string;
  text?: string;
  dynamic?: boolean;
  /** Fixed prefix of the URL, shown in front of the editable "ending" input (URL + dynamic) */
  urlPrefix?: string;
}

export interface WhatsAppTemplate {
  name: string;
  language: string;
  status: WhatsAppTemplateApprovalStatus;
  supported: boolean;
  unsupportedReason?: string;
  header?: WhatsAppTemplateHeader;
  body: WhatsAppTemplateBody;
  footer?: string;
  buttons?: WhatsAppTemplateButton[];
}

export type WhatsAppAudienceType = 'ALL' | 'PURCHASED' | 'NEVER_PURCHASED' | 'INACTIVE';

export interface WhatsAppAudience {
  type: WhatsAppAudienceType;
  /** Only for type INACTIVE */
  inactiveDays?: number;
  /** Optional on any audience type: "YYYY-MM-DD" */
  signedUpAfter?: string;
}

export interface WhatsAppAudiencePreview {
  willReceive: number;
  noPhone: number;
  optedOutByReply: number;
  duplicatePhone: number;
  unsupportedCountry?: number;
  /** matched = willReceive + notOptedIn + noPhone + optedOutByReply + unsupportedCountry + duplicatePhone */
  matched?: number;
  /** Only live after the backend's next merge — missing means 0, never a crash. */
  notOptedIn?: number;
}

export interface WhatsAppButtonValue {
  index: number;
  value: string;
}

export interface WhatsAppCampaignPreviewHeader {
  kind: 'IMAGE' | 'TEXT' | 'NONE';
  /** Only meaningful when kind is 'TEXT' */
  text?: string;
  /** Only meaningful when kind is 'IMAGE' */
  imageUrl?: string;
}

export interface WhatsAppCampaignPreviewButton {
  type: string;
  text: string;
  url?: string;
}

/**
 * The clean, render-safe shape normalizeCampaign() always produces — never the server's raw
 * preview payload, which may send header/body/footer as WhatsApp component objects
 * ({ type, text }) instead of plain strings. Every field here is a plain string (or a button
 * array of plain strings), safe to drop straight into JSX.
 */
export interface WhatsAppCampaignPreview {
  header: WhatsAppCampaignPreviewHeader;
  body: string;
  footer: string;
  buttons: WhatsAppCampaignPreviewButton[];
}

export interface WhatsAppCampaignStats {
  total: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  pending?: number;
}

export interface WhatsAppCampaign {
  id: string;
  name: string;
  templateName: string;
  templateLanguage: string;
  /**
   * The server's copy of the template as it was when the campaign was created/sent
   * (name, language, category, status, parameterFormat, header, body, buttons, footer, supported).
   * Used as the source of truth for rendering a saved campaign — the live /templates list can
   * change (re-approved, renamed, removed) after the fact, and the report page must not depend on it.
   */
  templateSnapshot?: WhatsAppTemplate | null;
  headerMediaUrl?: string | null;
  headerText?: string | null;
  bodyValues: string[];
  buttonValues: WhatsAppButtonValue[];
  couponCode?: string | null;
  audience: WhatsAppAudience;
  status: WhatsAppCampaignStatus;
  scheduledAt?: string | null;
  pausedUntil?: string | null;
  lastError?: string | null;
  stats: WhatsAppCampaignStats;
  /** Always present after normalizeCampaign() — built client-side from templateSnapshot when the server omits it. */
  preview?: WhatsAppCampaignPreview;
  createdAt?: string;
  updatedAt?: string;
}

/** Body for POST /campaigns (create) and PATCH /campaigns/{id} (edit — send only changed fields) */
export interface WhatsAppCampaignInput {
  name: string;
  templateName: string;
  templateLanguage: string;
  headerMediaUrl?: string;
  headerText?: string;
  bodyValues: string[];
  buttonValues?: WhatsAppButtonValue[];
  couponCode?: string;
  audience: WhatsAppAudience;
}

export type WhatsAppRecipientStatus = 'PENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | 'SKIPPED' | 'CANCELLED' | string;

export interface WhatsAppRecipient {
  id: string;
  name: string;
  /** Masked by the backend, e.g. "91987•••3210" */
  phone: string;
  status: WhatsAppRecipientStatus;
  time?: string;
  errorCode?: string | number;
  reason?: string;
}

export interface WhatsAppRecipientListMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface WhatsAppRecipientList {
  recipients: WhatsAppRecipient[];
  meta: WhatsAppRecipientListMeta;
}

export interface WhatsAppCampaignListParams {
  page?: number;
  limit?: number;
  status?: WhatsAppCampaignStatus;
}

export interface WhatsAppCampaignListMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface WhatsAppCampaignList {
  campaigns: WhatsAppCampaign[];
  meta: WhatsAppCampaignListMeta;
}

/** Known VALIDATION_ERROR details[].path values, mapped onto form fields */
export type WhatsAppValidationFieldPath =
  | 'headerMediaUrl'
  | 'headerText'
  | 'couponCode'
  | `bodyValues.${number}`
  | `buttonValues.${number}`;
