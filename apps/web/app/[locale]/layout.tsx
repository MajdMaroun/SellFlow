import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '../globals.css';
import { cookies } from 'next/headers';
import { ThemeToggle } from '../../components/theme-toggle';
import type { ReactNode } from 'react';

export const metadata = { title: 'SellFlow' };
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const theme = (await cookies()).get('theme')?.value;
  return <html data-theme={theme} lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}><body>{children}<ThemeToggle label={locale === 'ar' ? 'تبديل المظهر' : 'Switch theme'} /></body></html>;
}
