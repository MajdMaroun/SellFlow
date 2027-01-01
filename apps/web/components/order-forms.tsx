'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type Props = {
  businessId: string;
  t: Record<string, string>;
};

type Customer = {
  id: string;
  fullName: string;
  phone: string;
};

type Variant = {
  id: string;
  sku: string;
  label: string;
  priceMinor: number;
  onHand: number;
  reserved: number;
};

type Product = {
  id: string;
  name: string;
  variants: Variant[];
};

type OrderLine = {
  variantId: string;
  quantity: number;
};

async function send(path: string, businessId: string, body: unknown) {
  const response = await fetch(`/api/v1/${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-business-id': businessId,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }

  return response.json();
}

function toMinor(value: string, digits: number): number | null {
  const normalized = value.trim().replace(',', '.');

  if (!normalized || !/^\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }

  const amount = Number(normalized);

  if (!Number.isFinite(amount) || amount < 0) {
    return null;
  }

  const result = Math.round(amount * 10 ** digits);

  return Number.isSafeInteger(result) ? result : null;
}

export function NewOrder({
  businessId,
  digits,
  t,
}: Props & { digits: number }) {
  const router = useRouter();

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [lines, setLines] = useState<OrderLine[]>([
    { variantId: '', quantity: 1 },
  ]);
  const [discount, setDiscount] = useState('0');
  const [delivery, setDelivery] = useState('0');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const headers = { 'x-business-id': businessId };

        const [customerResponse, productResponse] = await Promise.all([
          fetch('/api/v1/customers', { headers }),
          fetch('/api/v1/products', { headers }),
        ]);

        if (!customerResponse.ok || !productResponse.ok) {
          throw new Error('Could not load order data');
        }

        const [customerData, productData] = await Promise.all([
          customerResponse.json(),
          productResponse.json(),
        ]);

        if (active) {
          setCustomers(customerData);
          setProducts(productData);
        }
      } catch {
        if (active) setError(t.failed);
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => {
      active = false;
    };
  }, [businessId, t.failed]);

  function updateLine(index: number, changes: Partial<OrderLine>) {
    setLines((current) =>
      current.map((line, i) =>
        i === index ? { ...line, ...changes } : line,
      ),
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess(false);

    const discountMinor = toMinor(discount, digits);
    const deliveryMinor = toMinor(delivery, digits);

    if (
      !customerId ||
      lines.some((line) => !line.variantId || line.quantity < 1) ||
      discountMinor === null ||
      deliveryMinor === null
    ) {
      setError(t.incomplete);
      return;
    }

    setSaving(true);

    try {
      await send('orders', businessId, {
        customerId,
        key: crypto.randomUUID(),
        discountMinor,
        deliveryMinor,
        notes,
        items: lines.map((line) => ({
          variantId: line.variantId,
          quantity: line.quantity,
        })),
      });

      setSuccess(true);
      setCustomerId('');
      setLines([{ variantId: '', quantity: 1 }]);
      setDiscount('0');
      setDelivery('0');
      setNotes('');

      router.refresh();
    } catch {
      setError(t.failed);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p className="py-3">{t.new}...</p>;
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-4">
      <div className="space-y-1">
        <label className="block text-sm">{t.customer}</label>
        <select
          value={customerId}
          onChange={(e) => setCustomerId(e.target.value)}
          className="w-full rounded-lg border border-(--border) bg-transparent p-2"
          required
        >
          <option value="">{t.customer}</option>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.fullName} · {customer.phone}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-3">
        {lines.map((line, index) => (
          <div
            key={index}
            className="flex flex-wrap items-end gap-2"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <label className="block text-sm">{t.product}</label>
              <select
                value={line.variantId}
                onChange={(e) =>
                  updateLine(index, { variantId: e.target.value })
                }
                className="w-full rounded-lg border border-(--border) bg-transparent p-2"
                required
              >
                <option value="">{t.product}</option>
                {products.map((product) =>
                  product.variants.map((variant) => (
                    <option key={variant.id} value={variant.id}>
                      {product.name}
                      {variant.label ? ` · ${variant.label}` : ''}
                      {' · '}
                      {variant.sku}
                      {' · '}
                      {variant.priceMinor / 10 ** digits}
                    </option>
                  )),
                )}
              </select>
            </div>

            <div className="w-24 space-y-1">
              <label className="block text-sm">{t.quantity}</label>
              <input
                type="number"
                min="1"
                max="10000"
                value={line.quantity}
                onChange={(e) =>
                  updateLine(index, {
                    quantity: Number(e.target.value),
                  })
                }
                className="w-full rounded-lg border border-(--border) bg-transparent p-2"
                required
              />
            </div>

            {lines.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLines((current) =>
                    current.filter((_, i) => i !== index),
                  )
                }
                className="rounded-lg border border-(--border) px-3 py-2 text-sm"
              >
                {t.remove}
              </button>
            )}
          </div>
        ))}

        <button
          type="button"
          onClick={() =>
            setLines((current) => [
              ...current,
              { variantId: '', quantity: 1 },
            ])
          }
          className="text-sm underline"
        >
          + {t.product}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1 text-sm">
          {t.discount}
          <input
            type="text"
            inputMode="decimal"
            value={discount}
            onChange={(e) => setDiscount(e.target.value)}
            className="w-full rounded-lg border border-(--border) bg-transparent p-2"
          />
        </label>

        <label className="space-y-1 text-sm">
          {t.delivery}
          <input
            type="text"
            inputMode="decimal"
            value={delivery}
            onChange={(e) => setDelivery(e.target.value)}
            className="w-full rounded-lg border border-(--border) bg-transparent p-2"
          />
        </label>
      </div>

      <label className="block space-y-1 text-sm">
        {t.notes}
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={1000}
          className="w-full rounded-lg border border-(--border) bg-transparent p-2"
          rows={3}
        />
      </label>

      {error && <p className="text-sm text-red-500">{error}</p>}
      {success && <p className="text-sm text-green-600">{t.saved}</p>}

      <button
        type="submit"
        disabled={saving || customers.length === 0 || products.length === 0}
        className="rounded-lg bg-(--primary) px-4 py-2 font-medium disabled:opacity-50"
      >
        {saving ? '...' : t.create}
      </button>
    </form>
  );
}

const transitions: Record<string, string[]> = {
  NEW: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['SHIPPED', 'DELIVERED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'RETURNED'],
  DELIVERED: ['RETURNED'],
  CANCELLED: [],
  RETURNED: [],
};

export function StatusButtons({
  businessId,
  orderId,
  status,
  t,
}: Props & { orderId: string; status: string }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [restock, setRestock] = useState(true);

  const nextStatuses = transitions[status] ?? [];

  async function transition(to: string) {
    setSaving(true);
    setError('');

    try {
      await send(
        `orders/${orderId}/transition`,
        businessId,
        { to, restock: to === 'RETURNED' && restock },
      );

      router.refresh();
    } catch {
      setError(t.moveFailed);
    } finally {
      setSaving(false);
    }
  }

  if (nextStatuses.length === 0) return null;

  return (
    <div className="space-y-2">
      {nextStatuses.includes('RETURNED') && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={restock}
            onChange={(e) => setRestock(e.target.checked)}
          />
          {t.restock}
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        {nextStatuses.map((next) => (
          <button
            key={next}
            type="button"
            disabled={saving}
            onClick={() => transition(next)}
            className="rounded-lg border border-(--border) px-3 py-2 text-sm disabled:opacity-50"
          >
            {t[next] ?? next}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}
    </div>
  );
}