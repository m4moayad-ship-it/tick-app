import type { Locale } from '@tick/i18n';
import { FileWarning } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Fragment, type ReactNode } from 'react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { LogoMark } from '@/components/logo';
import { Link } from '@/i18n/navigation';

export const LEGAL_SECTIONS = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9'] as const;
/** تاريخ آخر تعديل للنص (يتغير مع النص فقط) */
export const LEGAL_UPDATED = '2026-12-12';

/** **نص** يصير غامقاً؛ لا HTML من الرسائل */
function rich(line: string): ReactNode {
  return line
    .split('**')
    .map((part, i) =>
      i % 2 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>,
    );
}

/**
 * الخصوصية والشروط: صفحتان عامتان بلا دخول، بالعربية والإنجليزية،
 * وعليهما شارة "مسودة" ظاهرة حتى يعتمدهما محامٍ. اللغات الأخرى تعرض الإنجليزية مع سطر يوضح ذلك.
 */
export async function LegalPage({ kind, locale }: { kind: 'privacy' | 'terms'; locale: Locale }) {
  const t = await getTranslations('legal');
  const ta = await getTranslations('app');
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {
    dateStyle: 'long',
    timeZone: 'Asia/Riyadh',
  }).format(new Date(`${LEGAL_UPDATED}T12:00:00Z`));
  const other = kind === 'privacy' ? 'terms' : 'privacy';
  return (
    <div className="min-h-dvh bg-bg text-text">
      <header className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-4 px-4 py-5">
        <Link href="/" className="flex items-center gap-3">
          <LogoMark size={36} />
          <span className="font-brand text-h3 font-bold">{ta('name')}</span>
        </Link>
        <LanguageSwitcher />
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pb-12">
        <div
          role="note"
          data-testid="legal-draft"
          className="flex gap-3 rounded-xl border-2 border-status-checking bg-status-checking-subtle p-4 text-status-checking"
        >
          <FileWarning aria-hidden size={26} className="mt-0.5 shrink-0" />
          <div className="flex flex-col gap-1">
            <p className="text-card-title font-bold">{t('draft')}</p>
            <p className="text-body text-text">{t('draftBody')}</p>
          </div>
        </div>
        {locale !== 'ar' && locale !== 'en' && (
          <p className="text-label text-text-secondary">{t('otherLanguage')}</p>
        )}
        <div className="flex flex-col gap-2">
          <h1 className="text-h1 font-bold">{t(`${kind}.title`)}</h1>
          <p className="text-caption text-text-secondary">{t('updated', { date })}</p>
          <p className="text-body-lg text-text-secondary">{t(`${kind}.lead`)}</p>
        </div>
        <nav aria-label={t('contents')} className="rounded-xl border border-border bg-surface p-4">
          <ol className="grid list-decimal gap-1 ps-5 text-label sm:grid-cols-2">
            {LEGAL_SECTIONS.map((s) => (
              <li key={s}>
                <a href={`#${s}`} className="hover:text-primary hover:underline">
                  {t(`${kind}.${s}.title`)}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        {LEGAL_SECTIONS.map((s, i) => (
          <section key={s} id={s} aria-labelledby={`${s}-h`} className="flex flex-col gap-2">
            <h2 id={`${s}-h`} className="text-h3 font-bold">
              {i + 1}. {t(`${kind}.${s}.title`)}
            </h2>
            {t(`${kind}.${s}.body`)
              .split('\n')
              .map((line, j) => (
                <p key={j} className="text-body leading-relaxed">
                  {rich(line)}
                </p>
              ))}
          </section>
        ))}
        <footer className="flex flex-wrap gap-4 border-t border-border pt-6 text-label">
          <Link href={`/${other}`} className="text-primary underline underline-offset-4">
            {t(`${other}Link`)}
          </Link>
          <Link href="/" className="text-text-secondary underline underline-offset-4">
            {t('back')}
          </Link>
        </footer>
      </main>
    </div>
  );
}
