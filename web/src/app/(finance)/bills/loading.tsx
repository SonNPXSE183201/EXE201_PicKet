import { PaperCard, Skeleton } from "@/core/ui/kit";

export default function BillsLoading() {
  return (
    <div className="bills-page" aria-label="Đang tải kỳ thanh toán">
      <Skeleton width="160px" height="14px" />
      <Skeleton width="250px" height="34px" />
      <div className="bills-kpis">
        {Array.from({ length: 4 }, (_, index) => (
          <PaperCard key={index}>
            <Skeleton width="42px" height="42px" shape="block" />
            <Skeleton width="68%" height="24px" />
            <Skeleton width="50%" height="12px" />
          </PaperCard>
        ))}
      </div>
      <PaperCard>
        <Skeleton width="100%" height="230px" shape="block" />
      </PaperCard>
    </div>
  );
}
