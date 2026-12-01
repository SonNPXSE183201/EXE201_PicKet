import { PageHeader, PaperCard, Skeleton } from "@/core/ui/kit";
import "./weekly.css";

export default function WeeklyStoryLoading() {
  return (
    <div className="wk-page" aria-busy="true">
      <PageHeader
        title="Tổng kết tuần"
        subtitle="Đang tổng hợp nhịp thu chi trong tuần của bạn…"
      />
      <PaperCard className="wk-stage">
        <Skeleton shape="block" height="168px" />
        <div className="wk-kpis">
          {Array.from({ length: 3 }, (_, index) => (
            <PaperCard key={index}>
              <Skeleton width="45%" />
              <Skeleton shape="block" height="36px" />
              <Skeleton width="65%" />
            </PaperCard>
          ))}
        </div>
      </PaperCard>
      <PaperCard className="wk-highlights-card">
        <Skeleton width="35%" />
        <Skeleton shape="block" height="54px" />
        <Skeleton shape="block" height="54px" />
        <Skeleton shape="block" height="54px" />
      </PaperCard>
    </div>
  );
}
