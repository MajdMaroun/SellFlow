import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Logout } from '../../../components/logout';
import { requireSession } from '../../../lib/api';

const text = {
  en: { out: 'Log out', products: 'Products and stock', customers: 'Customers', orders: 'Orders', today: 'Today', last: 'days', from: 'From', to: 'To', show: 'Show',
    netSales: 'Net sales', received: 'Money received', held: 'With couriers now', total: 'Orders created', pending: 'Pending', done: 'Delivered', cancelled: 'Cancelled',
    count: 'Products', low: 'Low stock', chart: 'Sales by day', best: 'Best sellers', recent: 'Recent orders', none: 'Nothing to show yet.' },
  ar: { out: 'تسجيل الخروج', products: 'المنتجات والمخزون', customers: 'الزبائن', orders: 'الطلبات', today: 'اليوم', last: 'يوماً', from: 'من', to: 'إلى', show: 'عرض',
    netSales: 'صافي المبيعات', received: 'المبالغ المستلمة', held: 'لدى شركات التوصيل حالياً', total: 'الطلبات المنشأة', pending: 'قيد الإنجاز', done: 'تم التسليم', cancelled: 'ملغاة',
    count: 'المنتجات', low: 'مخزون منخفض', chart: 'المبيعات حسب اليوم', best: 'الأكثر مبيعاً', recent: 'أحدث الطلبات', none: 'لا يوجد ما يعرض بعد.' },
};

export default async function Dashboard({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string>> }) {
  const { locale } = await params;
  const t = locale === 'ar' ? text.ar : text.en;
  const query = new URLSearchParams(Object.entries(await searchParams).filter(([k, v]) => ['days', 'from', 'to'].includes(k) && v));
  const mine = await requireSession(locale, 'businesses');
  if (!mine[0]) redirect(`/${locale}/onboarding`);
  const headers = { 'x-business-id': mine[0].id };
  const [business, d] = await Promise.all([requireSession(locale, 'business', headers), requireSession(locale, `dashboard?${query}`, headers)]);
  const digits = d.currency === 'LBP' ? 0 : 2;
  const money = (minor: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: d.currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(minor / 10 ** digits);
  const count = (...s: string[]) => d.statuses.filter((r: any) => !s.length || s.includes(r.status)).reduce((n: number, r: any) => n + r.count, 0);
  const cards = [...(d.daily ? [[t.netSales, money(d.netSales)], [t.received, money(d.received)], [t.held, money(d.held)]] : []),
    [t.total, count()], [t.pending, count('NEW', 'CONFIRMED', 'PREPARING', 'READY', 'SHIPPED')], [t.done, count('DELIVERED')], [t.cancelled, count('CANCELLED')], [t.count, d.products], [t.low, d.low]];
  const max = Math.max(1, ...(d.daily ?? []).map((x: any) => x.net));
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <header className="flex justify-between"><h1 className="text-2xl font-semibold">{business.name}</h1><Logout locale={locale} label={t.out} /></header>
      <nav className="flex gap-4 underline">{(['orders', 'products', 'customers'] as const).map((p) => <Link key={p} href={`/${locale}/${p}`}>{t[p]}</Link>)}</nav>
      <nav className="flex flex-wrap gap-3 underline">{[1, 7, 30, 90].map((n) => <Link key={n} href={`?days=${n}`}>{n === 1 ? t.today : `${n} ${t.last}`}</Link>)}</nav>
      <form className="flex flex-wrap items-end gap-2">
        {(['from', 'to'] as const).map((n) => <label key={n}>{t[n]}<input type="date" name={n} required defaultValue={d[n]} className="field" /></label>)}
        <button className="min-h-11 underline">{t.show}</button>
      </form>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {cards.map(([label, value]) => <div key={label} className="rounded-xl bg-(--card) p-3"><dt className="text-sm">{label}</dt><dd className="text-xl font-semibold">{value}</dd></div>)}
      </dl>
      {d.daily && <section className="rounded-xl bg-(--card) p-4"><h2 className="font-semibold">{t.chart}</h2>
        {!d.daily.length && <p>{t.none}</p>}
        {d.daily.map((x: any) => <div key={x.day} className="flex items-center gap-2 text-sm"><span dir="ltr">{x.day}</span>
          <span className="grow"><span className="block h-3 rounded bg-(--brand)" style={{ width: `${(x.net / max) * 100}%` }} /></span><span>{money(x.net)}</span></div>)}
      </section>}
      {[[t.best, d.best.map((b: any) => `${b.name} × ${b.quantity}`)], [t.recent, d.recent.map((o: any) => `#${o.number} ${o.customer}`)]].map(([title, list]: any) => (
        <section key={title} className="rounded-xl bg-(--card) p-4"><h2 className="font-semibold">{title}</h2>
          {!list.length && <p>{t.none}</p>}<ul>{list.map((line: string) => <li key={line}><bdi>{line}</bdi></li>)}</ul></section>
      ))}
    </main>
  );
}
