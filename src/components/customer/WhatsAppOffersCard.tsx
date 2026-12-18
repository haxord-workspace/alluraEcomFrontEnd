import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, Loader2, AlertTriangle } from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import {
  getMarketingPreferences,
  setMarketingPreferences,
  marketingPreferencesErrorMessage,
  type WhatsAppMarketingPreference,
} from '../../service/marketingPreferences';


export const WhatsAppOffersCard: React.FC = () => {
  const { customer, showToast } = useShop();

  const [pref, setPref] = useState<WhatsAppMarketingPreference | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  // Monotonic sequence guard so an older GET response can never overwrite a newer GET or toggle.
  const requestSeqRef = useRef(0);

  const hasPhoneNumber = !!(
    (typeof customer?.phone === 'string' && customer.phone.trim()) ||
    customer?.addresses?.some(a => a.phone?.number?.trim())
  );

  const loadPreferences = useCallback(async () => {
    const reqId = ++requestSeqRef.current;
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await getMarketingPreferences();
      if (reqId !== requestSeqRef.current) return;
      setPref(res.whatsapp);
    } catch (err) {
      if (reqId !== requestSeqRef.current) return;
      setLoadError(marketingPreferencesErrorMessage(err, 'Could not load WhatsApp offers preference.'));
    } finally {
      if (reqId === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const reqId = ++requestSeqRef.current;
    getMarketingPreferences()
      .then(res => {
        if (reqId !== requestSeqRef.current) return;
        setPref(res.whatsapp);
        setLoadError(null);
      })
      .catch(err => {
        if (reqId !== requestSeqRef.current) return;
        setLoadError(marketingPreferencesErrorMessage(err, 'Could not load WhatsApp offers preference.'));
      })
      .finally(() => {
        if (reqId === requestSeqRef.current) {
          setIsLoading(false);
        }
      });
  }, []);

  const applyToggleRef = useRef<((targetOptedIn: boolean, previousPref: WhatsAppMarketingPreference) => Promise<void>) | null>(null);

  const applyToggle = useCallback(
    async (targetOptedIn: boolean, previousPref: WhatsAppMarketingPreference) => {
      const reqId = ++requestSeqRef.current;
      setPref({ ...previousPref, optedIn: targetOptedIn });
      setIsUpdating(true);

      try {
        const res = await setMarketingPreferences(targetOptedIn, 'account');
        if (reqId !== requestSeqRef.current) return;
        setPref(res.whatsapp);
        showToast(
          res.whatsapp.optedIn ? 'WhatsApp offers turned on' : 'WhatsApp offers turned off',
          res.whatsapp.optedIn ? 'success' : 'info'
        );
      } catch (err) {
        if (reqId !== requestSeqRef.current) return;
        setPref(previousPref);
        const message = marketingPreferencesErrorMessage(
          err,
          'Could not update WhatsApp offers preference.'
        );
        showToast(message, 'error', {
          label: 'Retry',
          onClick: () => {
            void applyToggleRef.current?.(targetOptedIn, previousPref);
          },
        });
      } finally {
        if (reqId === requestSeqRef.current) {
          setIsUpdating(false);
        }
      }
    },
    [showToast]
  );

  useEffect(() => {
    applyToggleRef.current = applyToggle;
  }, [applyToggle]);

  const handleToggle = () => {
    if (isLoading || loadError || isUpdating || pref === null) return;
    void applyToggle(!pref.optedIn, pref);
  };

  return (
    <div className="bg-allura-card border border-allura-border/80 rounded-2xl p-5 sm:p-6 shadow-subtle">
      <div className="flex items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-full bg-[#25D366]/10 text-[#128C7E] flex items-center justify-center flex-shrink-0">
            <MessageCircle size={18} />
          </div>

          <div className="min-w-0 space-y-1">
            <label
              id="whatsapp-offers-label"
              htmlFor="whatsapp-offers-switch"
              className="block font-serif text-base font-normal text-allura-text cursor-pointer"
            >
              WhatsApp Offers
            </label>

            {isLoading ? (
              <p className="text-xs font-sans text-allura-muted flex items-center gap-1.5">
                <Loader2 size={12} className="animate-spin flex-shrink-0" />
                <span>Loading preference…</span>
              </p>
            ) : loadError ? (
              <div className="flex flex-wrap items-center gap-2 text-xs font-sans text-rose-600">
                <AlertTriangle size={13} className="flex-shrink-0" />
                <span>{loadError}</span>
                <button
                  type="button"
                  onClick={() => void loadPreferences()}
                  className="font-bold text-allura-goldDark underline underline-offset-2 hover:text-allura-darkBrown min-h-[28px] px-1"
                >
                  Retry
                </button>
              </div>
            ) : pref !== null ? (
              <>
                <p className="text-xs font-sans font-semibold text-allura-text">
                  WhatsApp offers: {pref.optedIn ? 'On' : 'Off'}
                </p>
                {!pref.optedIn ? (
                  <p className="text-xs font-sans text-allura-muted leading-relaxed">
                    You won&apos;t receive WhatsApp offers. Order updates still arrive. Turn on to receive offers again.
                  </p>
                ) : (
                  <p className="text-xs font-sans text-allura-muted leading-relaxed">
                    Receive private boutique releases and curated WhatsApp offers.
                  </p>
                )}
              </>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {isUpdating && (
            <Loader2 size={14} className="animate-spin text-allura-goldDark" aria-hidden="true" />
          )}
          <button
            id="whatsapp-offers-switch"
            type="button"
            role="switch"
            aria-checked={pref?.optedIn ?? false}
            aria-labelledby="whatsapp-offers-label"
            disabled={isLoading || !!loadError || isUpdating || pref === null}
            onClick={handleToggle}
            className="relative inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-allura-gold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <span
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 ${pref?.optedIn ? 'bg-allura-darkBrown' : 'bg-stone-300'
                }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform duration-200 ${pref?.optedIn ? 'translate-x-6' : 'translate-x-1'
                  }`}
              />
            </span>
          </button>
        </div>
      </div>

      {!hasPhoneNumber && (
        <p className="mt-3 pt-3 border-t border-allura-border/50 text-xs font-sans text-allura-muted">
          Add your mobile number to receive offers —{' '}
          <Link
            to="/auth/complete-profile"
            className="font-semibold text-allura-goldDark underline underline-offset-2 hover:text-allura-darkBrown"
          >
            Update profile
          </Link>{' '}
          or{' '}
          <Link
            to="/account/addresses"
            className="font-semibold text-allura-goldDark underline underline-offset-2 hover:text-allura-darkBrown"
          >
            manage addresses
          </Link>
          .
        </p>
      )}
    </div>
  );
};
