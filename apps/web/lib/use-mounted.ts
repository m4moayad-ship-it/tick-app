'use client';

import { useSyncExternalStore } from 'react';

const noop = () => () => {};

/**
 * true في المتصفح بعد الترطيب، false على الخادم. لا يعتمد على requestAnimationFrame
 * (الذي لا يعمل في تبويب بالخلفية)، فالمحتوى يظهر دائماً.
 */
export function useMounted(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}
