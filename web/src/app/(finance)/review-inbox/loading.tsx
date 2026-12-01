import { PaperCard, Skeleton } from "@/core/ui/kit";

export default function ReviewInboxLoading() {
  return (
    <div className="review-page" aria-label="Đang tải hộp rà soát">
      <Skeleton width="180px" height="14px" />
      <Skeleton width="260px" height="34px" />
      <div className="review-kpis">
        {Array.from({ length: 4 }, (_, index) => (
          <PaperCard key={index}>
            <Skeleton width="42px" height="42px" shape="block" />
            <Skeleton width="65%" height="24px" />
            <Skeleton width="48%" height="12px" />
          </PaperCard>
        ))}
      </div>
      <PaperCard>
        <Skeleton width="100%" height="250px" shape="block" />
      </PaperCard>
    </div>
  );
}
