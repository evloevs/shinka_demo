import { notFound } from "next/navigation";
import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { BookingForm } from "@/components/client/booking-form";
import { ClientFrame } from "@/components/client/frame";
import { POPULAR_MAKES } from "@/core/vehicle/makes";
import type { Locale } from "@/lib/format";
import { getCatalog, getPointBySlug, toPublicPoint } from "@/server/points/public";

export default function BookPage({ params }: PageProps<"/[locale]/q/[slug]/book">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#f2f1ec]" />}>
      <BookContent params={params} />
    </Suspense>
  );
}

async function BookContent({ params }: { params: PageProps<"/[locale]/q/[slug]/book">["params"] }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const point = await getPointBySlug(slug);
  if (!point) notFound();
  const catalog = await getCatalog(point.id);
  const pub = toPublicPoint(point);

  return (
    <ClientFrame point={pub} locale={locale as Locale}>
      <BookingForm point={pub} services={catalog.services} rules={catalog.rules} makes={[...POPULAR_MAKES]} />
    </ClientFrame>
  );
}
