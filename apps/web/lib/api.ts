import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

/** Server-side GET with the visitor's session. Redirects to login if it is not valid. */
export async function requireSession(locale: string, path = 'auth/me', headers: Record<string, string> = {}) {
  const sid = (await cookies()).get('sid')?.value;
  if (!sid) redirect(`/${locale}/login`);
  const res = await fetch(`${process.env.API_URL ?? 'http://localhost:4000'}/api/v1/${path}`,
    { headers: { ...headers, cookie: `sid=${sid}` }, cache: 'no-store' });
  if (res.status === 401) redirect(`/${locale}/login`);
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}
