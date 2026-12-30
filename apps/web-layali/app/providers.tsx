'use client';
import type { ReactNode } from 'react';
import { MotionConfig } from 'motion/react';
import { LangProvider, StaffProvider } from '@tabliya/api-client';
import { Toaster } from '@/components/ui';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <LangProvider>
        <StaffProvider>
          {children}
          <Toaster />
        </StaffProvider>
      </LangProvider>
    </MotionConfig>
  );
}
