import { PaperCard, Skeleton } from "@/core/ui/kit";
import "./budgets.css";

export default function BudgetsLoading() {
  return (
    <div className="bdg-page" aria-busy="true" aria-label="Đang tải túi ngân sách">
      <PaperCard className="uk-loading-card">
        <Skeleton width="150px" />
        <Skeleton width="240px" height="36px" shape="block" />
        <Skeleton width="100%" height="12px" />
      </PaperCard>
      <div className="bdg-skeleton-grid" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <PaperCard className="uk-loading-card" key={index}>
            <Skeleton shape="circle" />
            <Skeleton width="60%" />
            <Skeleton width="80%" height="24px" shape="block" />
            <Skeleton width="100%" />
          </PaperCard>
        ))}
      </div>
    </div>
  );
}
