import { PaperCard, Skeleton } from "@/core/ui/kit";
import "./forecast-page.css";

export default function ForecastLoading() {
  return (
    <div
      className="fc-page fcp-page"
      aria-busy="true"
      aria-label="Đang tải dự báo"
    >
      <div className="fcp-loading-grid" aria-hidden="true">
        <PaperCard className="uk-loading-card">
          <Skeleton width="42%" />
          <Skeleton width="72%" height="36px" shape="block" />
          <Skeleton width="58%" />
        </PaperCard>
        <PaperCard className="uk-loading-card">
          <Skeleton width="50%" />
          <Skeleton width="100%" height="84px" shape="block" />
        </PaperCard>
        <PaperCard className="uk-loading-card fcp-loading-span">
          <Skeleton width="35%" />
          <Skeleton width="100%" height="150px" shape="block" />
        </PaperCard>
      </div>
    </div>
  );
}
