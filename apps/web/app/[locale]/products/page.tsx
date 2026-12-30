import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AdjustStock, NewProduct } from '../../../components/product-forms';
import { requireSession } from '../../../lib/api';

const text = {
  en: { title: 'Products and stock', back: 'Dashboard', name: 'Product name', code: 'SKU (your product code)', label: 'Size or color', price: 'Selling price', cost: 'Cost price', low: 'Low-stock alert at',
    add: 'Add product', change: '+ or − quantity', reason: 'Reason', update: 'Update stock', stock: 'In stock', lowTag: 'Low stock', search: 'Search', empty: 'No products found.',
    prev: 'Previous', next: 'Next', saved: 'Saved', failed: 'Could not save. Check the values and available stock.', sku: 'That SKU is already used.', denied: 'You do not have permission.', badPrice: 'Enter a valid price.' },
  ar: { title: 'المنتجات والمخزون', back: 'لوحة التحكم', name: 'اسم المنتج', code: 'رمز المنتج (SKU)', label: 'المقاس أو اللون', price: 'سعر البيع', cost: 'سعر التكلفة', low: 'تنبيه انخفاض المخزون عند',
    add: 'إضافة منتج', change: 'الكمية (+ أو −)', reason: 'السبب', update: 'تحديث المخزون', stock: 'المتوفر', lowTag: 'مخزون منخفض', search: 'بحث', empty: 'لا توجد منتجات.',
    prev: 'السابق', next: 'التالي', saved: 'تم الحفظ', failed: 'تعذر الحفظ. تحقق من القيم والكمية المتوفرة.', sku: 'رمز المنتج مستخدم.', denied: 'ليست لديك صلاحية.', badPrice: 'أدخل سعراً صحيحاً.' },
};

export default async function Products({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<{ search?: string; page?: string }> }) {
  const { locale } = await params;
  const { search = '', page = '1' } = await searchParams;
  const t = locale === 'ar' ? text.ar : text.en;
  const mine = await requireSession(locale, 'businesses');
  if (!mine[0]) redirect(`/${locale}/onboarding`);
  const { id, role } = mine[0];
  const headers = { 'x-business-id': id };
  const current = Math.max(1, Math.trunc(Number(page)) || 1);
  const [business, products] = await Promise.all([
    requireSession(locale, 'business', headers),
    requireSession(locale, `products?${new URLSearchParams({ search, page: String(current) })}`, headers),
  ]);
  const digits = business.currency === 'LBP' ? 0 : 2;
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: business.currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
  const canEdit = role !== 'EMPLOYEE';
  const link = (p: number) => `?${new URLSearchParams({ search, page: String(p) })}`;
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <Link href={`/${locale}/dashboard`} className="underline">{t.back}</Link>
      <h1 className="text-2xl font-semibold">{t.title}</h1>
      {canEdit && <NewProduct businessId={id} digits={digits} t={t} />}
      <form className="flex gap-2"><input name="search" defaultValue={search} aria-label={t.search} className="field" /><button className="underline">{t.search}</button></form>
      {!products.length && <p>{t.empty}</p>}
      {products.map((p: any) => (
        <section key={p.id} className="space-y-3 rounded-xl bg-(--card) p-4">
          <h2 className="font-semibold">{p.name}</h2>
          {p.variants.map((v: any) => (
            <div key={v.id} className="space-y-2 border-t border-(--line) pt-2">
              <p><bdi>{v.sku}</bdi> {v.label}: {money.format(v.priceMinor / 10 ** digits)} · {t.stock}: {v.onHand - v.reserved}
                {v.low && <strong> · {t.lowTag}</strong>}</p>
              {canEdit && <AdjustStock businessId={id} variantId={v.id} t={t} />}
            </div>
          ))}
        </section>
      ))}
      <nav className="flex justify-between underline">
        {current > 1 ? <Link href={link(current - 1)}>{t.prev}</Link> : <span />}
        {products.length === 25 && <Link href={link(current + 1)}>{t.next}</Link>}
      </nav>
    </main>
  );
}
