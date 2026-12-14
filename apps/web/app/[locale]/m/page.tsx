'use client';

import { useEffect } from 'react';
import { HOME_BY_ROLE } from '@/components/field/field-shell';
import { useViewer } from '@/demo/store';
import { useRouter } from '@/i18n/navigation';

/** يفتح الشاشة الرئيسية حسب دور المستخدم. */
export default function FieldIndex() {
  const me = useViewer();
  const router = useRouter();
  useEffect(() => {
    router.replace(HOME_BY_ROLE[me.role]);
  }, [me.role, router]);
  return null;
}
