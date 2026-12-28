import type { Card, Lang, StickerId, ToolCall, Waiting } from '@fruit/shared';

/** One bubble in the assistant's chat. `confirm`: the action it waits a yes for. `next`: the action it waits an amount for.
 *  `lang`: the language it was said in, which the answer keeps. */
export interface ChatMsg {
  id: number; who: 'me' | 'bot'; text: string; card?: Card; sticker?: StickerId; tool?: string; confirm?: ToolCall; next?: Waiting; lang?: Lang; settled?: boolean; waiting?: boolean; go?: string;
}
let n = 1;
export const chatId = () => n++;
