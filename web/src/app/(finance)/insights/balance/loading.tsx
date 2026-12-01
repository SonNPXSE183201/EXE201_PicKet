import { PageHeader, PaperCard, Skeleton } from "@/core/ui/kit";
import "./balance.css";

export default function BalanceObservationsLoading() {
  return (
    <div className="bal-page" aria-busy="true">
      <PageHeader
        title="Quan sát số dư"
        subtitle="Đang dựng lại lịch sử số dư cuối ngày…"
      />
      <PaperCard className="bal-chart-card">
        <Skeleton width="30%" />
        <Skeleton shape="block" height="224px" />
      </PaperCard>
      <div className="bal-bottom-grid">
        <PaperCard className="bal-insight-card">
          <Skeleton width="42%" />
          <Skeleton width="80%" />
        </PaperCard>
        <PaperCard className="bal-prev-card">
          <Skeleton width="35%" />
          <Skeleton shape="block" height="36px" />
        </PaperCard>
      </div>
    </div>
  );
}
