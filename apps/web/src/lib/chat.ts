import type { Card, Chip, Lang, StickerId, ToolCall } from '@fruit/shared';

/** One bubble in the agent's chat. `confirm`: the action it waits a yes for. `chips`: buttons under it. `lang`: the
 *  language it was said in, which the answer keeps. `auto`: the agent spoke first. */
export interface ChatMsg {
  id: number; who: 'me' | 'bot'; text: string; at?: number; card?: Card; sticker?: StickerId; tool?: string; confirm?: ToolCall; chips?: Chip[]; lang?: Lang; settled?: boolean; waiting?: boolean; auto?: boolean;
}
let n = 1;
export const chatId = () => n++;
/** A conversation read back from the phone: new bubbles go on after its numbers. */
export const startAfter = (chat: ChatMsg[]) => { n = Math.max(n, ...chat.map((m) => m.id + 1)); };
