'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

export function CustomerForm({ businessId, t, customer }: { businessId: string; t: Record<string, string>; customer?: Record<string, string> }) {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true); setMessage('');
    const res = await fetch(`/api/v1/customers${customer ? `/${customer.id}` : ''}`, { method: customer ? 'PATCH' : 'POST',
      headers: { 'content-type': 'application/json', 'x-business-id': businessId }, body: JSON.stringify(Object.fromEntries(new FormData(form))) }).catch(() => null);
    setBusy(false);
    setMessage(res?.ok ? t.saved! : res?.status === 409 ? t.duplicate! : t.failed!);
    if (res?.ok) { if (!customer) form.reset(); router.refresh(); }
  }
  return (
    <form onSubmit={submit} className="grid gap-2 sm:grid-cols-2">
      {['fullName', 'phone', 'email', 'city', 'address', 'notes'].map((n) => (
        <label key={n}>{t[n]}<input name={n} defaultValue={customer?.[n]} className="field" required={n === 'fullName' || n === 'phone'}
          type={n === 'phone' ? 'tel' : n === 'email' ? 'email' : 'text'} /></label>
      ))}
      <button disabled={busy} className="min-h-11 rounded-lg bg-(--brand) text-(--on) sm:col-span-2">{t.save}</button>
      <p role="status">{message}</p>
    </form>
  );
}
