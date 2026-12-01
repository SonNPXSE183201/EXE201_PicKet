import { PageHeader, PaperCard, Skeleton } from "@/core/ui/kit";

export default function InsightsLoading() {
  return <div className="ins-page" aria-busy="true"><PageHeader title="Thống kê tài chính" subtitle="Đang tổng hợp thu chi của bạn…" /><div className="ins-kpis">{Array.from({ length: 4 }, (_, index) => <PaperCard key={index}><Skeleton width="42%" /><Skeleton shape="block" height="34px" /></PaperCard>)}</div><div className="ins-content-grid"><PaperCard><Skeleton width="40%" /><Skeleton shape="block" height="220px" /></PaperCard><PaperCard><Skeleton width="50%" /><Skeleton shape="block" height="180px" /></PaperCard></div></div>;
}
