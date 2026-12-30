import { notFound } from 'next/navigation';

export const metadata = { title: 'Invoice', robots: { index: false, follow: false }, referrer: 'no-referrer' };
const text = {
  en: { invoice: 'Invoice', item: 'Item', qty: 'Qty', price: 'Price', subtotal: 'Subtotal', discount: 'Discount', delivery: 'Delivery', total: 'Total', paid: 'Paid', due: 'Balance due', closed: 'This order was cancelled or returned.', print: 'To print or save as PDF, use your browser’s Print option.' },
  ar: { invoice: 'فاتورة', item: 'المنتج', qty: 'الكمية', price: 'السعر', subtotal: 'المجموع الفرعي', discount: 'الخصم', delivery: 'التوصيل', total: 'المجموع', paid: 'المدفوع', due: 'المبلغ المتبقي', closed: 'تم إلغاء هذا الطلب أو إرجاعه.', print: 'للطباعة أو الحفظ بصيغة PDF استخدم خيار الطباعة في المتصفح.' },
};

export default async function Invoice({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  const t = locale === 'ar' ? text.ar : text.en;
  const res = await fetch(`${process.env.API_URL ?? 'http://localhost:4000'}/api/v1/public/invoices/${encodeURIComponent(token)}`, { cache: 'no-store' });
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`API ${res.status}`);
  const { number, snapshot: s, issuedAt, status, paid } = await res.json();
  const digits = s.currency === 'LBP' ? 0 : 2;
  const money = (minor: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: s.currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(minor / 10 ** digits);
  const closed = status === 'CANCELLED' || status === 'RETURNED';
  return (
    <main className="mx-auto max-w-2xl space-y-4 bg-(--card) p-6">
      <header className="flex justify-between">
        <div><h1 className="text-2xl font-semibold"><bdi>{s.business}</bdi></h1><bdi dir="ltr">{s.businessPhone}</bdi></div>
        <div>{t.invoice} #{number}<br />{new Date(issuedAt).toLocaleDateString(locale, { timeZone: 'Asia/Beirut' })}</div>
      </header>
      <p><bdi>{s.customer}</bdi> · <bdi dir="ltr">{s.phone}</bdi></p>
      {closed && <p><strong>{t.closed}</strong></p>}
      <table className="w-full text-start">
        <thead><tr>{[t.item, t.qty, t.price].map((h) => <th key={h} className="border-b border-(--line) py-1 text-start">{h}</th>)}</tr></thead>
        <tbody>{s.items.map((i: any, n: number) => <tr key={n}><td><bdi>{i.name}</bdi></td><td>{i.quantity}</td><td>{money(i.price)}</td></tr>)}</tbody>
      </table>
      <dl className="grid grid-cols-2 gap-1">
        {[[t.subtotal, s.subtotal], [t.discount, s.discount], [t.delivery, s.delivery], [t.total, s.total], [t.paid, paid], ...(closed ? [] : [[t.due, s.total - paid]])]
          .map(([label, value]) => <div key={label} className="contents"><dt>{label}</dt><dd className="text-end">{money(value)}</dd></div>)}
      </dl>
      <p className="text-sm print:hidden">{t.print}</p>
    </main>
  );
}
