import Link from 'next/link';
import { redirect } from 'next/navigation';
import { NewOrder, StatusButtons } from '../../../components/order-forms';
import { OrderMoney } from '../../../components/order-money';
import { InvoiceLink } from '../../../components/invoice-link';
import { requireSession } from '../../../lib/api';

const text = {
  en: { title: 'Orders', back: 'Dashboard', new: 'New order', customer: 'Search customer', product: 'Search product', quantity: 'Quantity', remove: 'Remove',
    discount: 'Discount', delivery: 'Delivery fee', notes: 'Notes', create: 'Create order', saved: 'Order created', failed: 'Could not create the order.', incomplete: 'Choose a customer and a product, and check the amounts.',
    money: 'Payment and delivery', amount: 'Amount (negative for a refund)', method: 'Payment method', courier: 'Held by courier', pay: 'Record payment', remit: 'Courier paid me', paid: 'Paid', held: 'With courier',
    CASH_ON_DELIVERY: 'Cash on delivery', CASH: 'Cash', BANK_TRANSFER: 'Bank transfer', OTHER: 'Other', address: 'Address', phone: 'Phone', provider: 'Delivery company', tracking: 'Tracking number', saveDelivery: 'Save delivery', done: 'Saved', moneyFailed: 'Could not save. Check the amount and your permission.',
    invoiceLink: 'Create invoice link', linkNote: 'Works for 30 days. A new link replaces the old one.', linkFailed: 'Could not create the link.',
    moveFailed: 'Could not change the status. Check available stock.', restock: 'Put items back in stock', empty: 'No orders yet.', prev: 'Previous', next: 'Next',
    NEW: 'New', CONFIRMED: 'Confirmed', PREPARING: 'Preparing', READY: 'Ready for delivery', SHIPPED: 'Shipped', DELIVERED: 'Delivered', CANCELLED: 'Cancelled', RETURNED: 'Returned' },
  ar: { title: 'الطلبات', back: 'لوحة التحكم', new: 'طلب جديد', customer: 'ابحث عن زبون', product: 'ابحث عن منتج', quantity: 'الكمية', remove: 'إزالة',
    discount: 'الخصم', delivery: 'رسوم التوصيل', notes: 'ملاحظات', create: 'إنشاء الطلب', saved: 'تم إنشاء الطلب', failed: 'تعذر إنشاء الطلب.', incomplete: 'اختر زبوناً ومنتجاً وتحقق من المبالغ.',
    money: 'الدفع والتوصيل', amount: 'المبلغ (سالب للاسترداد)', method: 'طريقة الدفع', courier: 'بحوزة شركة التوصيل', pay: 'تسجيل الدفعة', remit: 'استلمت المبلغ من شركة التوصيل', paid: 'المدفوع', held: 'لدى شركة التوصيل',
    CASH_ON_DELIVERY: 'الدفع عند الاستلام', CASH: 'نقداً', BANK_TRANSFER: 'تحويل مصرفي', OTHER: 'أخرى', address: 'العنوان', phone: 'الهاتف', provider: 'شركة التوصيل', tracking: 'رقم التتبع', saveDelivery: 'حفظ التوصيل', done: 'تم الحفظ', moneyFailed: 'تعذر الحفظ. تحقق من المبلغ والصلاحية.',
    invoiceLink: 'إنشاء رابط الفاتورة', linkNote: 'صالح لمدة 30 يوماً. الرابط الجديد يلغي السابق.', linkFailed: 'تعذر إنشاء الرابط.',
    moveFailed: 'تعذر تغيير الحالة. تحقق من المخزون المتوفر.', restock: 'إعادة المنتجات إلى المخزون', empty: 'لا توجد طلبات بعد.', prev: 'السابق', next: 'التالي',
    NEW: 'جديد', CONFIRMED: 'مؤكد', PREPARING: 'قيد التحضير', READY: 'جاهز للتوصيل', SHIPPED: 'تم الشحن', DELIVERED: 'تم التسليم', CANCELLED: 'ملغى', RETURNED: 'مرتجع' },
};

export default async function Orders({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ page?: string }> }) {
  const { locale } = await params;
  const t: Record<string, string> = locale === 'ar' ? text.ar : text.en;
  const mine = await requireSession(locale, 'businesses');
  if (!mine[0]) redirect(`/${locale}/onboarding`);
  const headers = { 'x-business-id': mine[0].id };
  const current = Math.max(1, Math.trunc(Number((await searchParams).page)) || 1);
  const [business, orders] = await Promise.all([requireSession(locale, 'business', headers), requireSession(locale, `orders?page=${current}`, headers)]);
  const digits = business.currency === 'LBP' ? 0 : 2;
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <Link href={`/${locale}/dashboard`} className="underline">{t.back}</Link>
      <h1 className="text-2xl font-semibold">{t.title}</h1>
      <details className="rounded-xl bg-(--card) p-4"><summary>{t.new}</summary><NewOrder businessId={mine[0].id} digits={digits} t={t} /></details>
      {!orders.length && <p>{t.empty}</p>}
      {orders.map((o: any) => (
        <section key={o.id} className="space-y-2 rounded-xl bg-(--card) p-4">
          <p><strong>#{o.number}</strong> <bdi>{o.customer}</bdi> · {new Intl.NumberFormat(locale, { style: 'currency', currency: o.currency,
            minimumFractionDigits: digits, maximumFractionDigits: digits }).format(o.totalMinor / 10 ** digits)} · {t[o.status]}</p>
          <ul>{o.items.map((i: any, n: number) => <li key={n}><bdi>{i.name}</bdi> × {i.quantity}</li>)}</ul>
          <p>{t.paid}: <bdi>{o.paid / 10 ** digits} {o.currency}</bdi>{o.held > 0 && <> · {t.held}: <bdi>{o.held / 10 ** digits} {o.currency}</bdi></>}</p>
          <OrderMoney businessId={mine[0].id} order={o} digits={digits} canManage={mine[0].role !== 'EMPLOYEE'} t={t} />
          <InvoiceLink businessId={mine[0].id} orderId={o.id} locale={locale} t={t} />
          <StatusButtons businessId={mine[0].id} orderId={o.id} status={o.status} t={t} />
        </section>
      ))}
      <nav className="flex justify-between underline">
        {current > 1 ? <Link href={`?page=${current - 1}`}>{t.prev}</Link> : <span />}
        {orders.length === 25 && <Link href={`?page=${current + 1}`}>{t.next}</Link>}
      </nav>
    </main>
  );
}
