import type { Card, StickerId, ToolCall } from '@fruit/shared';

/** One bubble in the assistant's chat. `confirm`: the action it waits a yes for. */
export interface ChatMsg {
  id: number; who: 'me' | 'bot'; text: string; card?: Card; sticker?: StickerId; tool?: string; confirm?: ToolCall; settled?: boolean; waiting?: boolean; go?: string;
}
let n = 1;
export const chatId = () => n++;
