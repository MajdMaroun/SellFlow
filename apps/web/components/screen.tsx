'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

type Field = [name: string, type: string, options?: string[], optional?: boolean];
export const screens: Record<string, { api: string; next?: string; links?: string[]; fields: Field[] }> = {
  register: { api: 'auth/register', next: 'verify', links: ['login'], fields: [['email', 'email'], ['password', 'password']] },
  verify: { api: 'auth/verify-email', next: 'login', fields: [['token', 'text']] },
  login: { api: 'auth/login', next: 'dashboard', links: ['register', 'forgot'], fields: [['email', 'email'], ['password', 'password']] },
  forgot: { api: 'auth/forgot-password', next: 'reset', links: ['login'], fields: [['email', 'email']] },
  reset: { api: 'auth/reset-password', next: 'login', fields: [['token', 'text'], ['password', 'password']] },
  onboarding: { api: 'businesses', next: 'dashboard', fields: [['name', 'text'], ['category', 'text', undefined, true], ['country', 'select', ['LB', 'AE', 'JO', 'SA']],
    ['currency', 'select', ['USD', 'LBP']], ['locale', 'select', ['en', 'ar']], ['contactPhone', 'tel', undefined, true]] },
};

export function Screen({ screen, locale, t }: { screen: string; locale: string; t: Record<string, string> }) {
  const { api, next, links = [], fields } = screens[screen]!;
  const router = useRouter();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setStatus('');
    const body = Object.fromEntries([...new FormData(e.currentTarget)].filter(([, v]) => v !== ''));
    try {
      const res = await fetch(`/api/v1/${api}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) setStatus(res.status === 429 ? 'many' : 'error');
      else if (next) router.push(`/${locale}/${next}`);
      else setStatus('done');
    } catch { setStatus('error'); }
    setBusy(false);
  }
  const names = new Intl.DisplayNames([locale], { type: 'region' });
  return (
    <main className="mx-auto max-w-md p-4 pt-12">
      <div className="flex justify-between text-sm"><b className="text-lg">SellFlow</b>
        <Link href={`/${locale === 'ar' ? 'en' : 'ar'}/${screen}`}>{t.other}</Link></div>
      <form key={screen} onSubmit={submit} className="mt-4 space-y-4 rounded-xl bg-(--card) p-6 shadow-sm">
        <h1 className="text-2xl font-semibold">{t[screen]}</h1>
        {(screen === 'verify' || screen === 'reset') && <p>{t.checkEmail}</p>}
        {fields.map(([name, type, options, optional]) => (
          <label key={name} className="block space-y-1"><span>{t[name]}</span>
            {options ? <select name={name} className="field" defaultValue={name === 'locale' ? locale : options[0]}>
              {options.map((o) => <option key={o} value={o}>{name === 'country' ? names.of(o) : o === 'ar' ? 'العربية' : o === 'en' ? 'English' : o}</option>)}
            </select> : <input name={name} type={type} required={!optional} minLength={name === 'password' ? 10 : undefined} className="field" />}
          </label>
        ))}
        {status && <p role="status">{t[status]}</p>}
        <button disabled={busy || status === 'done'} className="min-h-11 w-full rounded-lg bg-(--brand) font-semibold text-(--on) disabled:opacity-60">{t[screen]}</button>
        <div className="flex justify-between text-sm underline">{links.map((l) => <Link key={l} href={`/${locale}/${l}`}>{t[l]}</Link>)}</div>
      </form>
    </main>
  );
}
