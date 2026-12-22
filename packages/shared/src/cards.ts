// What the assistant can show in the chat, and its stickers (section 0.1, item 6).
export type Tone = 'leaf' | 'ripe' | 'rot' | 'dim';
export interface CardRow { label: string; sub?: string; value?: string; tone?: Tone }
export interface Card { type: 'receipt' | 'stats' | 'list'; title: string; rows: CardRow[]; total?: string; note?: string; go?: string }
export const STICKERS = {
  sold: 'Sold!', paid: 'Paid', fresh: 'Fresh today', sell_soon: 'Sell soon', debt_cleared: 'Debt cleared', on_the_way: 'On the way',
  well_done: 'Well done', thank_you: 'Thank you', good_morning: 'Good morning', good_night: 'Good night', full_crate: 'Stock is in', no_waste: 'No waste',
} as const;
export type StickerId = keyof typeof STICKERS;
export const isSticker = (s: unknown): s is StickerId => typeof s === 'string' && Object.prototype.hasOwnProperty.call(STICKERS, s);
