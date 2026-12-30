'use client';
import { useState } from 'react';

export function InvoiceLink({ businessId, orderId, locale, t }: { businessId: string; orderId: string; locale: string; t: Record<string, string> }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  async function create() {
    setFailed(false);
    const res = await fetch(`/api/v1/orders/${orderId}/invoice`, { method: 'POST', headers: { 'x-business-id': businessId } }).catch(() => null);
    if (!res?.ok) return setFailed(true);
    setUrl(`${location.origin}/${locale}/invoice/${(await res.json()).token}`);
  }
  return (
    <div>
      <button onClick={create} className="underline">{t.invoiceLink}</button>
      {url && <p className="break-all"><a href={url} target="_blank" rel="noreferrer" dir="ltr" className="underline">{url}</a><br />{t.linkNote}</p>}
      {failed && <p role="status">{t.linkFailed}</p>}
    </div>
  );
}
