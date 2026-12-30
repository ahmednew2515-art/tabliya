/** Events carry only a topic; clients refetch through authorized REST endpoints. */
export const TOPICS = ['menu', 'orders', 'cart', 'floor', 'calls', 'notifications', 'shift', 'delivery', 'stock'] as const;
export type Topic = (typeof TOPICS)[number];

export interface ServerToClientEvents {
  change: (e: { topic: Topic; id?: string }) => void;
  notify: (n: { id: string; kind: string; params: Record<string, string | number>; createdAt: string }) => void;
}
export type ClientToServerEvents = Record<string, never>;
