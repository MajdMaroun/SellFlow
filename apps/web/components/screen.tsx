'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

type Field = [
  name: string,
  type: string,
  options?: string[],
  optional?: boolean,
];

export const screens: Record<
  string,
  {
    api: string;
    next?: string;
    links?: string[];
    fields: Field[];
  }
> = {
  register: {
    api: 'auth/register',
    next: 'verify',
    links: ['login'],
    fields: [
      ['email', 'email'],
      ['password', 'password'],
    ],
  },
  verify: {
    api: 'auth/verify-email',
    next: 'login',
    links: ['login'],
    fields: [['token', 'text']],
  },
  login: {
    api: 'auth/login',
    next: 'dashboard',
    links: ['register', 'forgot'],
    fields: [
      ['email', 'email'],
      ['password', 'password'],
    ],
  },
  forgot: {
    api: 'auth/forgot-password',
    links: ['login'],
    fields: [['email', 'email']],
  },
  reset: {
    api: 'auth/reset-password',
    next: 'login',
    links: ['login'],
    fields: [
      ['token', 'text'],
      ['password', 'password'],
    ],
  },
  onboarding: {
    api: 'businesses',
    next: 'dashboard',
    fields: [
      ['name', 'text'],
      ['category', 'text', undefined, true],
      ['country', 'select', ['LB', 'AE', 'JO', 'SA']],
      ['currency', 'select', ['USD', 'LBP']],
      ['locale', 'select', ['en', 'ar']],
      ['contactPhone', 'tel', undefined, true],
    ],
  },
};

export function Screen({
  screen,
  locale,
  t,
}: {
  screen: string;
  locale: string;
  t: Record<string, string>;
}) {
  const { api, next, links = [], fields } = screens[screen]!;
  const router = useRouter();

  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    setToken(params.get('token') ?? '');
    setEmail(params.get('email') ?? '');
  }, []);

  async function request(
    endpoint: string,
    body: Record<string, string>,
  ) {
    const res = await fetch(`/api/v1/${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(res.status === 429 ? 'many' : 'error');
    }

    return res;
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (busy) return;

    setBusy(true);
    setStatus('');

    const form = new FormData(e.currentTarget);
    const body = Object.fromEntries(
      [...form.entries()].map(([key, value]) => [
        key,
        String(value).trim(),
      ]),
    ) as Record<string, string>;

    try {
      await request(api, body);

      if (screen === 'register') {
        router.push(
          `/${locale}/verify?email=${encodeURIComponent(body.email)}`,
        );
        return;
      }

      if (screen === 'login' || screen === 'onboarding') {
        router.push(`/${locale}/${next}`);
        router.refresh();
        return;
      }

      if (screen === 'verify' || screen === 'reset') {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }

      setStatus('done');
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : 'error',
      );
    } finally {
      setBusy(false);
    }
  }

  async function resendVerification() {
    if (!email || busy) return;

    setBusy(true);
    setStatus('');

    try {
      await request('auth/resend-verification', { email });
      setStatus('resent');
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : 'error',
      );
    } finally {
      setBusy(false);
    }
  }

  const names = new Intl.DisplayNames([locale], {
    type: 'region',
  });

  return (
    <main className="mx-auto max-w-md p-4 pt-12">
      <div className="flex justify-between text-sm">
        <b className="text-lg">SellFlow</b>

        <Link
          href={`/${locale === 'ar' ? 'en' : 'ar'}/${screen}`}
        >
          {t.other}
        </Link>
      </div>

      <form
        key={screen}
        onSubmit={submit}
        className="mt-4 space-y-4 rounded-xl bg-(--card) p-6 shadow-sm"
      >
        <h1 className="text-2xl font-semibold">
          {t[screen]}
        </h1>

        {screen === 'verify' && (
          <p className="text-sm opacity-80">
            {t.verifyInstructions}
          </p>
        )}

        {screen === 'reset' && (
          <p className="text-sm opacity-80">
            {t.resetInstructions}
          </p>
        )}

        {screen === 'forgot' && (
          <p className="text-sm opacity-80">
            {t.forgotInstructions}
          </p>
        )}

        {fields.map(([name, type, options, optional]) => (
          <label
            key={name}
            className="block space-y-1"
          >
            <span>{t[name]}</span>

            {options ? (
              <select
                name={name}
                className="field"
                defaultValue={
                  name === 'locale' ? locale : options[0]
                }
              >
                {options.map((option) => (
                  <option key={option} value={option}>
                    {name === 'country'
                      ? names.of(option)
                      : option === 'ar'
                        ? 'العربية'
                        : option === 'en'
                          ? 'English'
                          : option}
                  </option>
                ))}
              </select>
            ) : (
              <input
                name={name}
                type={type}
                required={!optional}
                minLength={
                  name === 'password' ? 10 : undefined
                }
                maxLength={
                  name === 'password' ? 128 : undefined
                }
                defaultValue={
                  name === 'token' ? token : name === 'email' ? email : ''
                }
                readOnly={name === 'token' && !!token}
                autoComplete={
                  name === 'password'
                    ? screen === 'reset'
                      ? 'new-password'
                      : 'current-password'
                    : name === 'email'
                      ? 'email'
                      : 'off'
                }
                className="field"
              />
            )}
          </label>
        ))}

        {screen === 'reset' && (
          <label className="block space-y-1">
            <span>{t.confirmPassword}</span>
            <input
              name="confirmPassword"
              type="password"
              required
              minLength={10}
              maxLength={128}
              autoComplete="new-password"
              className="field"
            />
          </label>
        )}

        {status && (
          <p
            role="status"
            aria-live="polite"
            className="text-sm"
          >
            {t[status] ?? t.error}
          </p>
        )}

        <button
          disabled={busy || status === 'done'}
          className="min-h-11 w-full rounded-lg bg-(--brand) font-semibold text-(--on) disabled:opacity-60"
        >
          {busy ? t.loading : t[screen]}
        </button>

        {screen === 'verify' && email && (
          <button
            type="button"
            disabled={busy}
            onClick={resendVerification}
            className="w-full text-sm underline disabled:opacity-60"
          >
            {t.resendVerification}
          </button>
        )}

        <div className="flex justify-between text-sm underline">
          {links.map((link) => (
            <Link
              key={link}
              href={`/${locale}/${link}`}
            >
              {t[link]}
            </Link>
          ))}
        </div>
      </form>
    </main>
  );
}