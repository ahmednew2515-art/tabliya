'use client';
import { request } from './http';
import { useLive } from './live';

export interface Demo { enabled: boolean; restaurants: Array<{ slug: string; nameAr: string; nameEn: string; tables: Array<{ label: string; qrToken: string }> }> }
export const useDemo = () => useLive('demo', () => request<Demo>('/public/demo'));
