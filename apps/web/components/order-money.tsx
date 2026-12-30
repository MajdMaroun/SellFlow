'use client';
import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

export function OrderMoney({ businessId, order, digits, canManage, t }: { businessId: string; order: any; digits: number; canManage: boolean; t: Record<string, string> }) {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const key = useRef('');
  async function send(path: string, method: string, body?: object) {
    setBusy(true); setMessage('');
    const res = await fetch(`/api/v1/orders/${order.id}/${path}`, { method, body: body && JSON.stringify(body),
      headers: { 'content-type': 'application/json', 'x-business-id': businessId } }).catch(() => null);
    setBusy(false);
    setMessage(res?.ok ? t.done! : t.moneyFailed!);
    if (res?.ok) { key.current = ''; router.refresh(); }
    return res?.ok;
  }
  async function pay(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form);
    const amountMinor = Math.round(Number(f.get('amount')) * 10 ** digits);
    key.current ||= crypto.randomUUID();
    if (await send('payments', 'POST', { amountMinor, method: f.get('method'), heldByCourier: f.has('courier'), key: key.current })) form.reset();
  }
  function saveDelivery(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    send('delivery', 'PUT', Object.fromEntries(new FormData(e.currentTarget)));
  }
  return (
    <details><summary>{t.money}</summary>
      <form onSubmit={pay} onChange={() => (key.current = '')} className="flex flex-wrap items-center gap-2 py-2">
        <input name="amount" type="number" step={digits ? '0.01' : '1'} required aria-label={t.amount} placeholder={t.amount} className="field max-w-40" />
        <select name="method" aria-label={t.method} className="field max-w-56">
          {['CASH_ON_DELIVERY', 'CASH', 'BANK_TRANSFER', 'OTHER'].map((m) => <option key={m} value={m}>{t[m]}</option>)}
        </select>
        <label><input type="checkbox" name="courier" /> {t.courier}</label>
        <button disabled={busy} className="underline">{t.pay}</button>
        {canManage && order.held > 0 && <button type="button" disabled={busy} className="underline" onClick={() => send('remit', 'POST')}>{t.remit}</button>}
      </form>
      <form onSubmit={saveDelivery} className="grid gap-2 sm:grid-cols-2">
        {['address', 'phone', 'provider', 'tracking', 'notes'].map((n) => (
          <label key={n}>{t[n]}<input name={n} defaultValue={order.delivery?.[n]} required={n === 'address' || n === 'phone'} className="field" /></label>
        ))}
        <button disabled={busy} className="underline">{t.saveDelivery}</button>
      </form>
      <p role="status">{message}</p>
    </details>
  );
}
