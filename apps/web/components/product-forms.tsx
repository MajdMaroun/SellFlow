'use client';
import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type T = Record<string, string>;
/** Text to whole minor units without floating point. */
const toMinor = (text: string, digits: number) => {
  const [whole, fraction = ''] = text.trim().split('.');
  if (!/^\d+$/.test(whole!) || !/^\d*$/.test(fraction) || fraction.length > digits) return null;
  return Number(whole + fraction.padEnd(digits, '0'));
};

function useSend(businessId: string, t: T) {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function send(path: string, body: object) {
    setBusy(true); setMessage('');
    const res = await fetch(`/api/v1/${path}`, { method: 'POST', body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', 'x-business-id': businessId } }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { setMessage(res?.status === 409 ? t.sku! : res?.status === 403 ? t.denied! : t.failed!); return false; }
    setMessage(t.saved!); router.refresh(); return true;
  }
  return { send, busy, message, setMessage };
}

export function NewProduct({ businessId, digits, t }: { businessId: string; digits: number; t: T }) {
  const { send, busy, message, setMessage } = useSend(businessId, t);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, f = Object.fromEntries(new FormData(form)) as T;
    const priceMinor = toMinor(f.price!, digits), costMinor = f.cost ? toMinor(f.cost, digits) : undefined;
    if (priceMinor === null || costMinor === null) return setMessage(t.badPrice!);
    const ok = await send('products', { name: f.name, variants: [{ sku: f.code, label: f.label, priceMinor, costMinor, lowStockAt: Number(f.low || 0) }] });
    if (ok) form.reset();
  }
  return (
    <form onSubmit={submit} className="grid gap-2 rounded-xl bg-(--card) p-4 sm:grid-cols-2">
      {['name', 'code', 'label', 'price', 'cost', 'low'].map((n) => (
        <label key={n}>{t[n]}<input name={n} className="field" required={['name', 'code', 'price'].includes(n)}
          inputMode={['price', 'cost', 'low'].includes(n) ? 'decimal' : undefined} /></label>
      ))}
      <button disabled={busy} className="min-h-11 rounded-lg bg-(--brand) text-(--on) sm:col-span-2">{t.add}</button>
      <p role="status">{message}</p>
    </form>
  );
}

export function AdjustStock({ businessId, variantId, t }: { businessId: string; variantId: string; t: T }) {
  const { send, busy, message } = useSend(businessId, t);
  const key = useRef('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form);
    key.current ||= crypto.randomUUID(); // reused on retry, so stock changes once
    if (await send('inventory/adjustments', { variantId, change: Number(f.get('change')), reason: f.get('reason'), key: key.current })) {
      key.current = ''; form.reset();
    }
  }
  return (
    <form onSubmit={submit} onChange={() => (key.current = '')} className="flex flex-wrap gap-2">
      <input name="change" type="number" step="1" required aria-label={t.change} placeholder={t.change} className="field max-w-32" />
      <input name="reason" required minLength={2} aria-label={t.reason} placeholder={t.reason} className="field max-w-56" />
      <button disabled={busy} className="underline">{t.update}</button>
      <span role="status">{message}</span>
    </form>
  );
}
