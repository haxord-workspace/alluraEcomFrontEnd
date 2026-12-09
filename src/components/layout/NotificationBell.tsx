import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, MessageCircle, Loader2 } from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import { NotificationList } from './NotificationList';
import { Modal } from '../common/Modal';
import { useCloseOnScroll } from '../../hooks/useCloseOnScroll';
import { isPushSupported } from '../../service/firebase';
import { hasCustomerSession } from '../../service/api';
import {
  getMarketingPreferences,
  setMarketingPreferences,
  marketingPreferencesErrorMessage,
} from '../../service/marketingPreferences';

export const NotificationBell: React.FC = () => {
  const {
    customer,
    notifications,
    unreadNotificationCount,
    isLoadingNotifications,
    notificationsError,
    refreshNotifications,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    enablePushNotifications,
    showToast,
  } = useShop();
  const [isOpen, setIsOpen] = useState(false);
  const [allowModalOpen, setAllowModalOpen] = useState(false);
  const [whatsappOptedIn, setWhatsappOptedIn] = useState<boolean | null>(null);
  const [isAllowing, setIsAllowing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const close = () => setIsOpen(false);

  const isPushDisabled =
    isPushSupported() &&
    typeof Notification !== 'undefined' &&
    Notification.permission !== 'granted';

  const toggleOpen = () => {
    setIsOpen(v => {
      const next = !v;
      if (next) refreshNotifications();
      return next;
    });

    if (!customer || !hasCustomerSession()) {
      if (isPushDisabled) setAllowModalOpen(true);
      return;
    }

    getMarketingPreferences()
      .then(res => {
        setWhatsappOptedIn(res.whatsapp.optedIn);
        if (!res.whatsapp.optedIn || isPushDisabled) {
          setAllowModalOpen(true);
        }
      })
      .catch(() => {
        if (isPushDisabled) setAllowModalOpen(true);
      });
  };

  const handleAllow = async () => {
    setIsAllowing(true);
    try {
      if (whatsappOptedIn === false && customer && hasCustomerSession()) {
        const res = await setMarketingPreferences(true, 'account');
        setWhatsappOptedIn(res.whatsapp.optedIn);
        showToast('WhatsApp offers turned on', 'success');
      }

      if (isPushSupported() && typeof Notification !== 'undefined') {
        if (Notification.permission === 'default') {
          await enablePushNotifications();
        } else if (Notification.permission === 'denied') {
          showToast(
            'Browser notifications are blocked. Please enable them in your browser site settings.',
            'info'
          );
        }
      }

      setAllowModalOpen(false);
    } catch (err) {
      showToast(
        marketingPreferencesErrorMessage(err, 'Could not enable notifications. Please try again.'),
        'error'
      );
    } finally {
      setIsAllowing(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  // Close when the page is scrolled while open (scrolling the list itself keeps it open)
  useCloseOnScroll(isOpen, containerRef, close);

  const unreadNotifications = notifications.filter(n => !n.isRead);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={toggleOpen}
        className="text-[#000000] hover:text-[#561C08] transition-colors p-1 relative flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#561C08] focus-visible:ring-offset-1 rounded-full"
        aria-label="Notifications"
        aria-haspopup="true"
        aria-expanded={isOpen}
      >
        <Bell size={20} />
        {unreadNotificationCount > 0 && (
          <span className="absolute -top-1 -right-1.5 min-w-[16px] h-4 px-0.5 rounded-full bg-[#561C08] text-white text-[9px] font-bold flex items-center justify-center">
            {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-4 top-[72px] sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-80 bg-white border border-allura-border rounded-2xl shadow-luxury z-50 overflow-hidden animate-fade-in"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-allura-border">
            <span className="text-xs font-sans font-bold uppercase tracking-wider text-allura-text">Notifications</span>
            {unreadNotificationCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsAsRead}
                className="text-[11px] font-sans font-bold text-allura-goldDark hover:underline"
              >
                Mark all as read
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto">
            <NotificationList
              notifications={unreadNotifications}
              isLoading={isLoadingNotifications}
              error={notificationsError}
              emptyMessage="You're all caught up"
              onRetry={refreshNotifications}
              onMarkAsRead={markNotificationAsRead}
              onAfterNavigate={close}
            />
          </div>

          <Link
            to="/account/notifications"
            onClick={close}
            className="block text-center py-2.5 text-xs font-sans font-bold text-allura-goldDark hover:bg-allura-bgSecondary/60 border-t border-allura-border transition-colors"
          >
            View all notifications
          </Link>
        </div>
      )}

      <Modal
        open={allowModalOpen}
        onClose={() => {
          if (!isAllowing) setAllowModalOpen(false);
        }}
        isBusy={isAllowing}
        backdropClassName="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-allura-darkBrown/60 backdrop-blur-sm"
        panelClassName="relative bg-allura-card border border-allura-border rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md p-5 sm:p-6 shadow-luxury focus:outline-none"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3.5 pr-6">
            <div className="w-10 h-10 rounded-full bg-[#25D366]/10 text-[#128C7E] flex items-center justify-center flex-shrink-0">
              {whatsappOptedIn === false ? <MessageCircle size={18} /> : <Bell size={18} />}
            </div>
            <div className="space-y-1 min-w-0">
              <h3 className="font-serif text-lg text-allura-text font-normal">
                Allow Notifications &amp; Offers
              </h3>
              <p className="text-xs font-sans text-allura-muted leading-relaxed">
                {whatsappOptedIn === false
                  ? 'WhatsApp offers are currently turned off. Allow notifications to receive private boutique offers and order updates.'
                  : 'Notifications are currently disabled. Allow notifications to stay updated on your orders and private releases.'}
              </p>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setAllowModalOpen(false)}
              disabled={isAllowing}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 border border-allura-border rounded-xl text-xs font-sans font-semibold text-allura-muted hover:text-allura-text hover:bg-allura-bgSecondary transition-colors disabled:opacity-50"
            >
              Not now
            </button>
            <button
              type="button"
              onClick={() => void handleAllow()}
              disabled={isAllowing}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 bg-allura-darkBrown hover:bg-black text-white rounded-xl text-xs font-sans font-bold uppercase tracking-wider transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isAllowing ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Allowing…</span>
                </>
              ) : (
                <span>Allow</span>
              )}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
