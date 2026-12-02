import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { ClientFrame } from "@/components/client/frame";
import { TicketScreen } from "@/components/client/ticket-screen";
import type { Locale } from "@/lib/format";
import { getTicketView } from "@/server/tickets/client-service";

export const metadata = { title: "Мой талон — Shinka", robots: { index: false } };

export default function TicketPage({ params }: PageProps<"/[locale]/q/[slug]/t/[token]">) {
  return (
    <Suspense fallback={<TicketSkeleton />}>
      <TicketContent params={params} />
    </Suspense>
  );
}

async function TicketContent({ params }: { params: PageProps<"/[locale]/q/[slug]/t/[token]">["params"] }) {
  await connection(); // живые данные очереди — всегда на момент запроса
  const { locale, slug, token } = await params;
  setRequestLocale(locale);
  const view = await getTicketView(token);
  if (!view || view.point.slug !== slug) notFound();

  return (
    <ClientFrame point={view.point} locale={locale as Locale}>
      <TicketScreen initial={view} />
    </ClientFrame>
  );
}

function TicketSkeleton() {
  return (
    <div className="flex min-h-dvh flex-col gap-4 bg-[#f2f1ec] px-4 pt-20">
      <div className="mx-auto h-72 w-full max-w-xl animate-pulse rounded-[32px] bg-black/15" />
      <div className="mx-auto h-56 w-full max-w-xl animate-pulse rounded-[26px] bg-black/[0.06]" />
    </div>
  );
}
