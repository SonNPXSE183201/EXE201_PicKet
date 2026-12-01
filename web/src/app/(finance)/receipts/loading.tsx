import { PaperCard, Skeleton } from "@/core/ui/kit";

export default function ReceiptsLoading() {
  return (
    <div className="receipts-page" aria-label="Đang tải hóa đơn">
      <Skeleton width="180px" height="14px" />
      <Skeleton width="280px" height="34px" />
      <div className="receipt-kpis">
        {Array.from({ length: 4 }, (_, index) => (
          <PaperCard key={index}>
            <Skeleton width="42px" height="42px" shape="block" />
            <Skeleton width="70%" height="24px" />
            <Skeleton width="55%" height="12px" />
          </PaperCard>
        ))}
      </div>
      <PaperCard>
        <Skeleton width="100%" height="220px" shape="block" />
      </PaperCard>
    </div>
  );
}
