'use client';
import { useSyncExternalStore } from 'react';

export interface Toast { id: number; kind: 'info' | 'error' | 'success' | 'alert'; text: string }
let list: Toast[] = [];
let next = 1;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function toast(text: string, kind: Toast['kind'] = 'info') {
  const id = next++;
  list = [...list.slice(-2), { id, kind, text }];
  emit();
  setTimeout(() => dismiss(id), kind === 'error' ? 6000 : 4500);
}
export function dismiss(id: number) {
  list = list.filter((t) => t.id !== id);
  emit();
}
const empty: Toast[] = [];
export function useToasts(): Toast[] {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => list, () => empty);
}
