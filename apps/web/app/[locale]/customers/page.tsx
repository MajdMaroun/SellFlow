import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CustomerForm } from '../../../components/customer-form';
import { requireSession } from '../../../lib/api';

const text = {
  en: { title: 'Customers', back: 'Dashboard', add: 'Add customer', fullName: 'Full name', phone: 'Phone', email: 'Email', city: 'City', address: 'Address', notes: 'Notes',
    save: 'Save', saved: 'Saved', duplicate: 'This phone number is already saved.', failed: 'Could not save. Check the values.', search: 'Search', empty: 'No customers found.', export: 'Download CSV', prev: 'Previous', next: 'Next' },
  ar: { title: 'الزبائن', back: 'لوحة التحكم', add: 'إضافة زبون', fullName: 'الاسم الكامل', phone: 'الهاتف', email: 'البريد الإلكتروني', city: 'المدينة', address: 'العنوان', notes: 'ملاحظات',
    save: 'حفظ', saved: 'تم الحفظ', duplicate: 'رقم الهاتف محفوظ مسبقاً.', failed: 'تعذر الحفظ. تحقق من القيم.', search: 'بحث', empty: 'لا يوجد زبائن.', export: 'تنزيل CSV', prev: 'السابق', next: 'التالي' },
};

export default async function Customers({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<{ search?: string; page?: string }> }) {
  const { locale } = await params;
  const { search = '', page = '1' } = await searchParams;
  const t = locale === 'ar' ? text.ar : text.en;
  const mine = await requireSession(locale, 'businesses');
  if (!mine[0]) redirect(`/${locale}/onboarding`);
  const { id, role } = mine[0];
  const current = Math.max(1, Math.trunc(Number(page)) || 1);
  const customers = await requireSession(locale, `customers?${new URLSearchParams({ search, page: String(current) })}`, { 'x-business-id': id });
  const link = (p: number) => `?${new URLSearchParams({ search, page: String(p) })}`;
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <Link href={`/${locale}/dashboard`} className="underline">{t.back}</Link>
      <h1 className="text-2xl font-semibold">{t.title}</h1>
      <details className="rounded-xl bg-(--card) p-4"><summary>{t.add}</summary><CustomerForm businessId={id} t={t} /></details>
      <form className="flex gap-2"><input name="search" defaultValue={search} aria-label={t.search} className="field" /><button className="underline">{t.search}</button></form>
      {(role === 'OWNER' || role === 'ADMIN') && <a href={`/api/v1/customers/export?business=${id}`} className="underline">{t.export}</a>}
      {!customers.length && <p>{t.empty}</p>}
      {customers.map((c: any) => (
        <details key={c.id} className="rounded-xl bg-(--card) p-4">
          <summary><bdi>{c.fullName}</bdi> · <bdi dir="ltr">{c.phone}</bdi></summary>
          <CustomerForm businessId={id} t={t} customer={c} />
        </details>
      ))}
      <nav className="flex justify-between underline">
        {current > 1 ? <Link href={link(current - 1)}>{t.prev}</Link> : <span />}
        {customers.length === 25 && <Link href={link(current + 1)}>{t.next}</Link>}
      </nav>
    </main>
  );
}
