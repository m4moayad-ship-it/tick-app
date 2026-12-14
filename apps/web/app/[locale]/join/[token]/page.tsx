import { isInviteCode, normalizeInviteCode } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import { LogIn, UserPlus } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Illustration } from '@/components/illustrations';
import { LanguageSwitcher } from '@/components/language-switcher';
import { LogoMark } from '@/components/logo';
import { StateMessage } from '@/components/ui/primitives';
import { Link } from '@/i18n/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import { JoinConfirm } from './join-confirm';

/**
 * الانضمام برابط الدعوة: الرابط ورمز QR والرمز المكتوب كلها نفس الرمز من 6 خانات.
 * الزائر بلا حساب لا يرى اسم الشركة (حتى لا يصير الرابط وسيلة لتخمين الشركات)؛ يسجّل أو يدخل ثم يرجع هنا.
 */
export default async function JoinPage({
  params,
}: {
  params: Promise<{ locale: Locale; token: string }>;
}) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('join');
  const raw = decodeURIComponent(token);
  const code = isInviteCode(raw) ? normalizeInviteCode(raw) : null;
  const { data } = await (await supabaseServer()).auth.getUser();
  const back = encodeURIComponent(`/join/${code ?? ''}`);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 py-6">
      <div className="flex items-center justify-between">
        <LogoMark size={48} />
        <LanguageSwitcher />
      </div>
      {!code ? (
        <StateMessage
          illustration={<Illustration name="error" />}
          title={t('invalidTitle')}
          body={t('invalidBody')}
        />
      ) : data.user ? (
        <JoinConfirm code={code} />
      ) : (
        <div className="flex flex-1 flex-col justify-center gap-6 text-center">
          <Illustration name="team" />
          <div className="flex flex-col gap-2">
            <h1 className="text-h1 font-bold">{t('guestTitle')}</h1>
            <p className="text-body-lg text-text-secondary">{t('guestBody')}</p>
          </div>
          <div className="flex flex-col gap-3">
            <Link
              href={`/signup?next=${back}`}
              className="inline-flex min-h-touch-primary items-center justify-center gap-3 rounded-xl bg-primary px-6 text-card-title font-semibold text-on-primary shadow-sm hover:bg-primary-hover"
            >
              <UserPlus aria-hidden size={22} />
              {t('createAccount')}
            </Link>
            <Link
              href={`/login?next=${back}`}
              className="inline-flex min-h-touch-min items-center justify-center gap-2.5 rounded-xl border border-border-input bg-surface px-5 text-label font-semibold text-text hover:bg-bg"
            >
              <LogIn aria-hidden size={20} />
              {t('haveAccount')}
            </Link>
          </div>
        </div>
      )}
    </main>
  );
}
