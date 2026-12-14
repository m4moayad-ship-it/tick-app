'use client';

import { AppErrorView } from '@/components/app-error';

export default function LocaleError({ reset }: { error: Error; reset: () => void }) {
  return <AppErrorView reset={reset} />;
}
