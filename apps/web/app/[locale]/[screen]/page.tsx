import { notFound } from 'next/navigation';
import en from '../../../messages/en.json';
import ar from '../../../messages/ar.json';
import { requireSession } from '../../../lib/api';
import { Screen } from '../../../components/screen';

const names = ['register', 'verify', 'login', 'forgot', 'reset', 'onboarding'];
export default async function Page({ params }: { params: Promise<{ locale: string; screen: string }> }) {
  const { locale, screen } = await params;
  if (!['en', 'ar'].includes(locale) || !names.includes(screen)) notFound();
  if (screen === 'onboarding') await requireSession(locale);
  return <Screen screen={screen} locale={locale} t={locale === 'ar' ? ar : en} />;
}
