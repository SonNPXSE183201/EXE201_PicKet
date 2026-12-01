import { PageHeader, PaperCard, Skeleton } from "@/core/ui/kit";

export default function BillingLoading() {
  return <div className="bill-page" aria-busy="true"><PageHeader title="Picket Pro" subtitle="Đang tải gói sử dụng…" /><PaperCard><Skeleton shape="block" height="64px" /></PaperCard><div className="bill-loading-grid">{Array.from({ length: 3 }, (_, index) => <PaperCard key={index}><Skeleton width="50%" /><Skeleton shape="block" height="200px" /></PaperCard>)}</div></div>;
}
