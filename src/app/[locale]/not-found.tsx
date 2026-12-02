import { SearchX } from "lucide-react";
import { getTranslations } from "next-intl/server";

export default async function NotFound() {
  const t = await getTranslations("point");
  return (
    <main className="flex min-h-dvh flex-1 flex-col items-center justify-center gap-3 bg-[#f2f1ec] px-6 text-center text-[#0e0e10]">
      <SearchX className="size-14 opacity-40" />
      <h1 className="font-display text-2xl font-bold">{t("notFound")}</h1>
      <p className="max-w-sm text-[#0e0e10]/60">{t("notFoundHint")}</p>
    </main>
  );
}
