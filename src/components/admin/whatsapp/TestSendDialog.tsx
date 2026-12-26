import React, { useEffect, useState } from 'react';
import { Loader2, Check, X as XIcon, Trash2, Plus } from 'lucide-react';
import { Modal } from '../../common/Modal';
import {
  testWhatsAppCampaign,
  whatsappCampaignDisplayMessage,
} from '../../../service/whatsappCampaigns';
import { useAdmin } from '../../../context/AdminContext';
import { readLocal, writeLocal } from '../../../utils/whatsappLocalStore';

interface TestSendDialogProps {
  open: boolean;
  onClose: () => void;
  campaignId: string;
  defaultPhone?: string;
  /** Seeds the "Name (for {name})" field so the admin sees the substitution immediately instead of a blank field. */
  defaultName?: string;
  onSuccess: (message: string) => void;
}

interface SavedTestNumber {
  phone: string;
  label?: string;
}

interface SendResult {
  phone: string;
  status: 'pending' | 'sending' | 'ok' | 'error';
  message?: string;
}

const SEND_GAP_MS = 500;

/** Test-send dialog with a saved "test numbers" manager and sequential multi-number sending. */
export const TestSendDialog: React.FC<TestSendDialogProps> = ({ open, onClose, campaignId, defaultPhone, defaultName, onSuccess }) => {
  const { currentAdmin } = useAdmin();
  const adminId = currentAdmin?.id || '';

  const [savedNumbers, setSavedNumbers] = useState<SavedTestNumber[]>(() => readLocal(adminId, 'test-numbers', []));
  const [selected, setSelected] = useState<Set<string>>(() => new Set(defaultPhone ? [defaultPhone] : []));
  const [name, setName] = useState(defaultName || '');

  // Re-seed the name field from the campaign's preview name each time the dialog opens, so it's
  // never blank by default — but never overwrite what the admin is actively typing.
  useEffect(() => {
    if (open) setName(prev => prev || defaultName || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const [newPhone, setNewPhone] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SendResult[]>([]);

  const persistNumbers = (next: SavedTestNumber[]) => {
    setSavedNumbers(next);
    writeLocal(adminId, 'test-numbers', next);
  };

  const addNumber = () => {
    const phone = newPhone.trim();
    if (!phone) return;
    if (savedNumbers.some(n => n.phone === phone)) {
      setSelected(prev => new Set(prev).add(phone));
      setNewPhone('');
      setNewLabel('');
      return;
    }
    const next = [...savedNumbers, { phone, label: newLabel.trim() || undefined }];
    persistNumbers(next);
    setSelected(prev => new Set(prev).add(phone));
    setNewPhone('');
    setNewLabel('');
  };

  const removeNumber = (phone: string) => {
    persistNumbers(savedNumbers.filter(n => n.phone !== phone));
    setSelected(prev => {
      const next = new Set(prev);
      next.delete(phone);
      return next;
    });
  };

  const toggleSelected = (phone: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(phone)) next.delete(phone);
      else next.add(phone);
      return next;
    });
  };

  const errorFor = (err: any): string =>
    whatsappCampaignDisplayMessage(err, "Couldn't send the test message. Please check the number and try again.");

  const handleSend = async () => {
    const phones = Array.from(selected);
    if (phones.length === 0) return;
    setError(null);
    setIsSending(true);
    setResults(phones.map(phone => ({ phone, status: 'pending' })));

    let successCount = 0;
    for (let i = 0; i < phones.length; i++) {
      const phone = phones[i];
      setResults(prev => prev.map(r => (r.phone === phone ? { ...r, status: 'sending' } : r)));
      try {
        await testWhatsAppCampaign(campaignId, phone, name.trim());
        successCount++;
        setResults(prev => prev.map(r => (r.phone === phone ? { ...r, status: 'ok' } : r)));
      } catch (err) {
        setResults(prev => prev.map(r => (r.phone === phone ? { ...r, status: 'error', message: errorFor(err) } : r)));
      }
      if (i < phones.length - 1) await new Promise(resolve => setTimeout(resolve, SEND_GAP_MS));
    }

    setIsSending(false);
    if (successCount === phones.length) {
      onSuccess(
        phones.length > 1
          ? `${successCount} test messages sent. Check WhatsApp.`
          : 'Test sent. Check WhatsApp.'
      );
    } else if (successCount > 0) {
      onSuccess(`${successCount}/${phones.length} test messages sent — see results below.`);
    }
  };

  return (
    <Modal open={open} onClose={onClose} isBusy={isSending} size="sm" labelledBy="test-send-title">
      <div className="p-6 space-y-4">
        <h3 id="test-send-title" className="font-serif text-xl text-allura-text">Send a test message</h3>

        <div>
          <label htmlFor="test-send-name" className="block text-[10px] uppercase font-bold text-stone-500 mb-1">
            Name (for {'{name}'})
          </label>
          <input
            id="test-send-name"
            type="text"
            maxLength={60}
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="there"
            style={{ fontSize: 16 }}
            className="w-full min-h-[44px] p-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-800"
          />
          <p className="text-[10px] text-allura-muted mt-1">Left empty, we&apos;ll use &ldquo;there&rdquo;.</p>
        </div>

        <div>
          <label className="block text-[10px] uppercase font-bold text-stone-500 mb-1">Test numbers</label>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {savedNumbers.length === 0 && (
              <p className="text-[11px] text-allura-muted font-sans">No saved test numbers yet — add one below.</p>
            )}
            {savedNumbers.map(n => {
              const result = results.find(r => r.phone === n.phone);
              return (
                <label key={n.phone} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-stone-50">
                  <input
                    type="checkbox"
                    checked={selected.has(n.phone)}
                    onChange={() => toggleSelected(n.phone)}
                    className="w-4 h-4 accent-[#561C08]"
                  />
                  <span className="flex-1 text-xs font-sans text-stone-700 truncate">
                    {n.phone}{n.label ? ` — ${n.label}` : ''}
                  </span>
                  {result?.status === 'sending' && <Loader2 size={13} className="animate-spin text-stone-400" />}
                  {result?.status === 'ok' && <Check size={14} className="text-emerald-600" />}
                  {result?.status === 'error' && (
                    <span title={result.message}>
                      <XIcon size={14} className="text-rose-500" />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeNumber(n.phone)}
                    aria-label={`Remove ${n.phone}`}
                    className="text-stone-400 hover:text-rose-600"
                  >
                    <Trash2 size={13} />
                  </button>
                </label>
              );
            })}
          </div>

          <div className="flex gap-1.5 mt-2">
            <input
              type="tel"
              value={newPhone}
              onChange={e => setNewPhone(e.target.value)}
              placeholder="+91 98765 43210"
              style={{ fontSize: 16 }}
              className="flex-1 min-w-0 min-h-[40px] p-2 bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-stone-800 text-xs"
            />
            <input
              type="text"
              value={newLabel}
              onChange={e => setNewLabel(e.target.value)}
              placeholder="Label (optional)"
              style={{ fontSize: 16 }}
              className="w-28 min-h-[40px] p-2 bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-stone-800 text-xs"
            />
            <button
              type="button"
              onClick={addNumber}
              disabled={!newPhone.trim()}
              aria-label="Add test number"
              className="w-10 min-h-[40px] flex items-center justify-center border border-stone-200 rounded-lg text-stone-600 hover:bg-stone-50 disabled:opacity-50"
            >
              <Plus size={15} />
            </button>
          </div>
        </div>

        {results.some(r => r.status === 'error') && (
          <div className="space-y-0.5">
            {results.filter(r => r.status === 'error').map(r => (
              <p key={r.phone} className="text-[11px] text-rose-600 font-sans">{r.phone}: {r.message}</p>
            ))}
          </div>
        )}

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
            disabled={isSending || selected.size === 0}
            className="px-5 py-2.5 min-h-[44px] text-xs font-sans font-bold uppercase tracking-wider bg-[#561C08] hover:bg-[#561C08]/90 text-white rounded-lg disabled:opacity-50 flex items-center gap-2"
          >
            {isSending && <Loader2 size={13} className="animate-spin" />}
            Send Test{selected.size > 1 ? ` (${selected.size})` : ''}
          </button>
        </div>
      </div>
    </Modal>
  );
};
