'use client';

import type { ReactNode } from 'react';
import { DemoTour } from '@/components/demo-tour';
import { OfflineSync } from '@/components/field/offline-sync';
import { SessionProvider } from '@/components/session-provider';
import { UrgentAlerts } from '@/components/urgent-alerts';

export default function FieldLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      {children}
      <OfflineSync />
      <DemoTour />
      <UrgentAlerts />
    </SessionProvider>
  );
}
