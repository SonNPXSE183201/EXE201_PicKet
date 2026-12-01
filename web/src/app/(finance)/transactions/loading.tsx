import { PaperCard, Skeleton } from "@/core/ui/kit";

export default function TransactionsLoading() {
  return (
    <div className="tx-page" aria-label="Đang tải giao dịch">
      <Skeleton width="150px" height="14px" />
      <Skeleton width="240px" height="34px" />
      <div className="tx-overview">
        {Array.from({ length: 4 }, (_, index) => (
          <PaperCard key={index}>
            <Skeleton width="42px" height="42px" shape="block" />
            <Skeleton width="70%" height="25px" />
            <Skeleton width="55%" height="12px" />
          </PaperCard>
        ))}
      </div>
      <PaperCard>
        <Skeleton width="100%" height="260px" shape="block" />
      </PaperCard>
    </div>
  );
}
