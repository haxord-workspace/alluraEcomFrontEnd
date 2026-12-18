import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageCircle, X, Phone, Loader2 } from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import { Modal } from '../common/Modal';
import { updateCustomerProfile, profilePhone, profileErrorMessage } from '../../service/customer';
import { mobileNumberError } from '../../utils/userValidation';

/** The one place the repeat delay is defined. */
const REPEAT_MS = 5 * 60 * 1000;
const dismissedKey = (customerId: string) => `allura_phone_nudge_dismissed_${customerId}`;

const readDismissedAt = (customerId: string): number => {
  try {
    return Number(localStorage.getItem(dismissedKey(customerId)) || '0');
  } catch {
    return 0;
  }
};

const clearDismissedAt = (customerId: string) => {
  try {
    localStorage.removeItem(dismissedKey(customerId));
  } catch {
    // ignore storage errors
  }
};

/**
 * Floating nudge for a signed-in customer with no saved mobile number (typically a Google
 * sign-in, since the email/password signup form requires one). Shows right after login, and
 * re-appears every REPEAT_MS after being closed, until a number is saved.
 */
export const AddPhoneNumberNudge: React.FC = () => {
  const { customer, completeProfile } = useShop();
  const location = useLocation();
  const isCheckout = location.pathname === '/checkout';

  const hasPhoneNumber = !!(
    (typeof customer?.phone === 'string' && customer.phone.trim()) ||
    customer?.addresses?.some(a => a.phone?.number)
  );
  const customerId = customer?.id ?? null;
  const eligible = !!customerId && !hasPhoneNumber;

  const [visible, setVisible] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [phoneValue, setPhoneValue] = useState('');
  const [phoneFieldError, setPhoneFieldError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // Bumped on close to force the scheduling effect to re-read the freshly-written timestamp.
  const [dismissTick, setDismissTick] = useState(0);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // undefined = not yet observed this session (e.g. page refresh into an already-logged-in
  // session — the remaining wait must be kept, not cleared). null = confirmed logged out.
  const prevCustomerIdRef = useRef<string | null | undefined>(undefined);

  // On a fresh login (prev was a confirmed null -> now a customer) and on logout (prev was a
  // customer -> now null), clear the stored dismissal time. A page refresh of an already-active
  // session never sees that null -> customer transition, so its remaining wait is kept.
  useEffect(() => {
    const prev = prevCustomerIdRef.current;
    if (prev === null && customerId !== null) {
      clearDismissedAt(customerId);
    } else if (prev != null && customerId === null) {
      clearDismissedAt(prev);
    }
    prevCustomerIdRef.current = customerId;
  }, [customerId]);

  // Visibility: shown only while eligible and not suppressed (checkout/payment or the modal
  // itself), and only once the 5-minute wait since the last close has elapsed.
  const suppressed = isCheckout || isModalOpen;
  const canDisplay = eligible && !suppressed;

  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!canDisplay || !customerId) {
      setVisible(false);
      return;
    }

    let disposed = false;
    const remaining = REPEAT_MS - (Date.now() - readDismissedAt(customerId));
    if (remaining <= 0) {
      setVisible(true);
    } else {
      setVisible(false);
      timerRef.current = setTimeout(() => {
        if (!disposed) setVisible(true);
      }, remaining);
    }

    return () => {
      disposed = true;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [canDisplay, customerId, dismissTick]);

  const handleDismiss = () => {
    setVisible(false);
    if (customerId) {
      try {
        localStorage.setItem(dismissedKey(customerId), String(Date.now()));
      } catch {
        // ignore storage errors
      }
    }
    setDismissTick(t => t + 1);
  };

  const handleOpenModal = () => {
    setPhoneFieldError('');
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    if (isSaving) return;
    setIsModalOpen(false);
    setPhoneFieldError('');
  };

  const handleSave = async () => {
    if (isSaving) return;
    const error = mobileNumberError(phoneValue);
    if (error) {
      setPhoneFieldError(error);
      return;
    }
    setIsSaving(true);
    try {
      const cleanPhone = phoneValue.replace(/\D/g, '').slice(0, 10);
      const updated = await updateCustomerProfile({ phone: { countryCode: '+91', number: cleanPhone } });
      completeProfile({ phone: profilePhone(updated) || `+91 ${cleanPhone}` });
      if (customerId) clearDismissedAt(customerId);
      setIsModalOpen(false);
      setPhoneValue('');
      setPhoneFieldError('');
    } catch (err) {
      setPhoneFieldError(profileErrorMessage(err, 'Could not save your number. Please try again.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      {visible && !isModalOpen && (
        <div
          role="status"
          aria-live="polite"
          style={{ bottom: 'calc(9.5rem + env(safe-area-inset-bottom, 0px))' }}
          className="fixed left-3 right-3 z-[45] animate-slide-up lg:left-auto lg:right-4 lg:top-20 lg:bottom-auto lg:w-full lg:max-w-[380px]"
        >
          <div className="bg-allura-card border border-allura-border rounded-2xl shadow-luxury p-4 flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-[#25D366]/10 text-[#128C7E] flex items-center justify-center flex-shrink-0">
              <MessageCircle size={16} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-sans font-bold text-allura-text">Please save your mobile number.</p>
              <p className="text-[11px] font-sans text-allura-muted mt-1 leading-relaxed">
                We'll use it for order updates and WhatsApp offers. Reply STOP anytime to stop offers.
              </p>
              <button
                type="button"
                onClick={handleOpenModal}
                className="mt-2.5 min-h-[44px] px-4 text-[11px] font-sans font-bold uppercase tracking-wide text-white bg-allura-darkBrown hover:bg-allura-softBrown rounded-lg transition-colors"
              >
                Add Number
              </button>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-allura-muted hover:text-allura-text flex-shrink-0 -mt-1.5 -mr-1.5"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      <Modal open={isModalOpen} onClose={handleCloseModal} size="sm" isBusy={isSaving} labelledBy="add-phone-nudge-title">
        <div className="p-6 space-y-4">
          <h3 id="add-phone-nudge-title" className="font-serif text-lg text-allura-text pr-6">
            Add Mobile Number
          </h3>
          <p className="text-xs font-sans text-allura-muted">
            We'll use it for order updates and WhatsApp offers. Reply STOP anytime to stop offers.
          </p>
          <div className="flex gap-2">
            <div className="flex items-center justify-center px-3 min-h-[44px] bg-allura-bgSecondary border border-allura-border rounded-xl text-xs font-sans font-medium text-allura-text select-none cursor-default shrink-0">
              +91
            </div>
            <div className="relative flex-1">
              <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-allura-muted pointer-events-none" />
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                value={phoneValue}
                onChange={e => {
                  setPhoneValue(e.target.value.replace(/\D/g, '').slice(0, 10));
                  setPhoneFieldError('');
                }}
                maxLength={10}
                placeholder="10-digit mobile number"
                style={{ fontSize: 16 }}
                data-autofocus
                className={`w-full pl-9 pr-3 min-h-[44px] bg-allura-bg border rounded-xl text-xs font-sans text-allura-text focus:outline-none focus:border-allura-gold ${
                  phoneFieldError ? 'border-red-400' : 'border-allura-border'
                }`}
              />
            </div>
          </div>
          {phoneFieldError && <p className="text-[11px] font-sans text-rose-600">{phoneFieldError}</p>}
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="w-full min-h-[44px] bg-allura-darkBrown hover:bg-allura-softBrown text-white rounded-xl text-xs font-sans font-bold uppercase tracking-widest flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isSaving && <Loader2 size={14} className="animate-spin" />}
            Save
          </button>
        </div>
      </Modal>
    </>
  );
};
