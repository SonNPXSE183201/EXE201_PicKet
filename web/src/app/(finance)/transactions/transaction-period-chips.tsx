"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FilterChip } from "@/core/ui/kit";

export function TransactionPeriodChips({
  active,
}: {
  active: "all" | "this-month" | "last-month";
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function choose(period: "all" | "this-month" | "last-month") {
    const next = new URLSearchParams(searchParams.toString());
    next.delete("from");
    next.delete("to");
    next.delete("page");
    next.delete("error");
    if (period === "all") next.delete("period");
    else next.set("period", period);
    const query = next.toString();
    router.push(query ? pathname + "?" + query : pathname);
  }

  return (
    <>
      <FilterChip active={active === "all"} onClick={() => choose("all")}>Tất cả</FilterChip>
      <FilterChip active={active === "this-month"} onClick={() => choose("this-month")}>Tháng này</FilterChip>
      <FilterChip active={active === "last-month"} onClick={() => choose("last-month")}>Tháng trước</FilterChip>
    </>
  );
}
