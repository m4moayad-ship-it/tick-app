'use client';

import { formatInviteCode } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import { Copy, Send } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import QRCode from 'qrcode';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, TextInput } from '@/components/ui/forms';
import { normalizeEmail } from '@/lib/auth/rules';
import { supabaseBrowser } from '@/lib/supabase/client';

/** أول دعوة لمدير الشركة: شخصية بدور المالك، فيدير موظفيه بنفسه (يدعو ويطرد ويرقّي). */
export function InviteManager({ companyId }: { companyId: string }) {
  const t = useTranslations('platform.manager');
  const locale = useLocale() as Locale;
  const ids = { email: useId(), name: useId() };
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<'email' | 'seat_limit' | 'failed' | null>(null);
  const [result, setResult] = useState<{ code: string; link: string; svg: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  if (result)
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="font-mono text-display font-bold tracking-widest" dir="ltr">
          {formatInviteCode(result.code)}
        </p>
        <div
          role="img"
          aria-label={t('qrA11y')}
          className="w-48 overflow-hidden rounded-xl [&_svg]:h-auto [&_svg]:w-full"
          dangerouslySetInnerHTML={{ __html: result.svg }}
        />
        <p className="text-label text-text-secondary">{t('ready', { email })}</p>
        <Button
          size="console"
          variant="secondary"
          icon={Copy}
          onClick={async () => {
            await navigator.clipboard.writeText(result.link);
            setCopied(true);
          }}
        >
          {copied ? t('copied') : t('copyLink')}
        </Button>
      </div>
    );

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const clean = normalizeEmail(email);
        if (!clean) return setProblem('email');
        setBusy(true);
        setProblem(null);
        const { data, error } = await supabaseBrowser().rpc('platform_invite_manager', {
          p_company: companyId,
          p_email: clean,
          p_name: name,
        });
        setBusy(false);
        if (error || !data) return setProblem(error?.code === '54000' ? 'seat_limit' : 'failed');
        const link = `${window.location.origin}/${locale}/join/${data}`;
        const svg = await QRCode.toString(link, {
          type: 'svg',
          margin: 4,
          errorCorrectionLevel: 'M',
        });
        setResult({ code: data, link, svg });
      }}
    >
      <Field
        htmlFor={ids.email}
        label={t('email')}
        hint={t('emailHint')}
        error={problem === 'email' ? t('errors.email') : undefined}
      >
        <TextInput
          id={ids.email}
          type="email"
          dir="ltr"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </Field>
      <Field htmlFor={ids.name} label={t('name')}>
        <TextInput
          id={ids.name}
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      {(problem === 'seat_limit' || problem === 'failed') && (
        <p role="alert" className="text-label font-semibold text-status-blocked">
          {t(`errors.${problem}`)}
        </p>
      )}
      <Button type="submit" size="console" icon={Send} loading={busy}>
        {t('create')}
      </Button>
    </form>
  );
}
