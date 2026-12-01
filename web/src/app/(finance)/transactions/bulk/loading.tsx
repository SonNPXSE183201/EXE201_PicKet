import { PaperCard, Skeleton } from "@/core/ui/kit";

export default function BulkTransactionsLoading() {
  return (
    <div className="tx-page">
      <Skeleton width="180px" height="14px" />
      <Skeleton width="310px" height="34px" />
      <PaperCard>
        <Skeleton width="100%" height="300px" shape="block" />
      </PaperCard>
    </div>
  );
}
