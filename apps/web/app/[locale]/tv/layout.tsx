'use client';

import type { ReactNode } from 'react';
import { SessionProvider } from '@/components/session-provider';

/** وضع غرفة العمليات: شاشة كاملة بلا قائمة اللوحة */
export default function TvLayout({ children }: { children: ReactNode }) {
  return <SessionProvider>{children}</SessionProvider>;
}
