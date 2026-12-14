'use client';

import type { ReactNode } from 'react';
import { ConsoleShell } from '@/components/console/console-shell';
import { DemoTour } from '@/components/demo-tour';
import { SessionProvider } from '@/components/session-provider';
import { UrgentAlerts } from '@/components/urgent-alerts';

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <ConsoleShell>{children}</ConsoleShell>
      <UrgentAlerts />
      <DemoTour />
    </SessionProvider>
  );
}
