import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from '../../common/Modal';
import {
  testWhatsAppCampaign,
  whatsappCampaignErrorMessage,
  whatsappCampaignErrorCode,
} from '../../../service/whatsappCampaigns';

interface TestSendDialogProps {
  open: boolean;
  onClose: () => void;
  campaignId: string;
  defaultPhone?: string;
  onSuccess: (message: string) => void;
}

/** Dialog to send a single test message for a saved draft, with the backend's known error codes mapped to friendly text. */
export const TestSendDialog: React.FC<TestSendDialogProps> = ({ open, onClose, campaignId, defaultPhone, onSuccess }) => {
  const [phone, setPhone] = useState(defaultPhone || '');
  const [name, setName] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSend = async () => {
    setIsSending(true);
    setError(null);
    try {
      await testWhatsAppCampaign(campaignId, phone.trim(), name.trim());
      onSuccess('Test sent. Check WhatsApp.');
      onClose();
    } catch (err) {
      const code = whatsappCampaignErrorCode(err);
      if (code === 'TEMPLATE_NOT_APPROVED') {
        setError('Waiting for Meta approval.');
      } else if (code === 'WHATSAPP_SEND_FAILED') {
        setError(whatsappCampaignErrorMessage(err, 'The test message could not be sent.'));
      } else {
        setError(whatsappCampaignErrorMessage(err, 'Could not send the test message.'));
      }
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} isBusy={isSending} size="sm" labelledBy="test-send-title">
      <div className="p-6 space-y-4">
        <h3 id="test-send-title" className="font-serif text-xl text-allura-text">Send a test message</h3>

        <div>
          <label htmlFor="test-send-phone" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
            Send a test to:
          </label>
          <input
            id="test-send-phone"
            type="tel"
            value={phone}
            onChange={e => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
            style={{ fontSize: 16 }}
            className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
          />
        </div>
        <div>
          <label htmlFor="test-send-name" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
            Name (for {'{name}'})
          </label>
          <input
            id="test-send-name"
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            style={{ fontSize: 16 }}
            className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
          />
        </div>

        {error && <p className="text-xs text-rose-600 font-sans">{error}</p>}

        <div className="flex items-center justify-end gap-3 pt-2 sticky bottom-0 bg-allura-card">
          <button
            type="button"
            onClick={onClose}
            disabled={isSending}
            className="px-4 py-2.5 min-h-[44px] text-xs font-sans font-semibold text-allura-muted hover:text-allura-text border border-allura-border rounded-lg"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={isSending || !phone.trim()}
            className="px-5 py-2.5 min-h-[44px] text-xs font-sans font-bold uppercase tracking-wider bg-[#561C08] hover:bg-[#561C08]/90 text-white rounded-lg disabled:opacity-50 flex items-center gap-2"
          >
            {isSending && <Loader2 size={13} className="animate-spin" />}
            Send Test
          </button>
        </div>
      </div>
    </Modal>
  );
};
