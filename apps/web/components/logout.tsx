'use client';
export function Logout({ locale, label }: { locale: string; label: string }) {
  async function logout() {
    const res = await fetch('/api/v1/auth/logout', { method: 'POST' });
    if (res.ok) location.assign(`/${locale}/login`);
  }
  return <button onClick={logout} className="underline">{label}</button>;
}
