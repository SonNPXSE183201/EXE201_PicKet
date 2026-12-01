import { PaperCard, Skeleton } from "@/core/ui/kit";
import "./planning.css";

export default function PlanningLoading() {
  return (
    <div className="pln-page" aria-busy="true" aria-label="Đang tải kế hoạch tài chính">
      <PaperCard className="uk-loading-card">
        <Skeleton width="200px" />
        <Skeleton width="280px" height="28px" shape="block" />
      </PaperCard>
      <div className="pln-plan-list" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <PaperCard className="uk-loading-card" key={index}>
            <Skeleton width="45%" />
            <Skeleton width="100%" height="12px" />
          </PaperCard>
        ))}
      </div>
    </div>
  );
}
