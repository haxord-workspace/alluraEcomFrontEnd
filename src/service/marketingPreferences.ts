import api from './api';
import { getBackendErrorMessage } from '../utils/apiResponse';

// -----------------------------------------------------------------------------
// Customer WhatsApp marketing opt-in — storefront only.
// Response envelope: { success, message, data }. Error envelope: { success:false, message, error:{ code } }.
//   GET   /customer/marketing-preferences
//   PATCH /customer/marketing-preferences  body: { whatsapp, source }
// -----------------------------------------------------------------------------

export type MarketingPreferenceSource = 'signup' | 'checkout' | 'account';

export interface WhatsAppMarketingPreference {
  optedIn: boolean;
  updatedAt: string | null;
  source: MarketingPreferenceSource | null;
}

export interface MarketingPreferences {
  whatsapp: WhatsAppMarketingPreference;
}

const mapPreferences = (raw: any): MarketingPreferences => ({
  whatsapp: {
    optedIn: !!raw?.whatsapp?.optedIn,
    updatedAt: raw?.whatsapp?.updatedAt ?? null,
    source: raw?.whatsapp?.source ?? null,
  },
});

/** GET /customer/marketing-preferences */
export const getMarketingPreferences = async (): Promise<MarketingPreferences> => {
  const response = await api.get('/customer/marketing-preferences');
  return mapPreferences(response.data?.data ?? response.data);
};

/** PATCH /customer/marketing-preferences */
export const setMarketingPreferences = async (
  whatsapp: boolean,
  source: MarketingPreferenceSource
): Promise<MarketingPreferences> => {
  const response = await api.patch('/customer/marketing-preferences', { whatsapp, source });
  return mapPreferences(response.data?.data ?? response.data);
};

export const marketingPreferencesErrorMessage = (error: any, fallback: string): string =>
  getBackendErrorMessage(error, fallback);
