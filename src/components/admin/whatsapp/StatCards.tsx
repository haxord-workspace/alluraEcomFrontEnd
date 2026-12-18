import React from 'react';
import type { WhatsAppCampaignStats } from '../../../types/whatsappCampaign';

interface StatCardsProps {
  stats: WhatsAppCampaignStats;
}

const CARDS: { key: keyof WhatsAppCampaignStats; label: string; tone: string }[] = [
  { key: 'total', label: 'Total', tone: 'text-[#561C08]' },
  { key: 'sent', label: 'Sent', tone: 'text-stone-900' },
  { key: 'delivered', label: 'Delivered', tone: 'text-emerald-700' },
  { key: 'read', label: 'Read', tone: 'text-blue-700' },
  { key: 'failed', label: 'Failed', tone: 'text-rose-700' },
];

/** Total · Sent · Delivered · Read · Failed, 2-col grid on mobile. */
export const StatCards: React.FC<StatCardsProps> = ({ stats }) => (
  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
    {CARDS.map(card => (
      <div
        key={card.key}
        className={`bg-white border border-stone-200 rounded-2xl p-4 shadow-xs space-y-1 ${card.key === 'total' ? 'col-span-2 sm:col-span-1' : ''}`}
      >
        <span className="text-[10px] font-bold uppercase text-stone-400">{card.label}</span>
        <p className={`font-serif text-2xl font-bold ${card.tone}`}>{stats[card.key] ?? 0}</p>
      </div>
    ))}
  </div>
);
