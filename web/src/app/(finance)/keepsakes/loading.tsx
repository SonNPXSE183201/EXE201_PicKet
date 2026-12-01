import { PageHeader, PaperCard, Skeleton } from "@/core/ui/kit";

export default function KeepsakesLoading() {
  return <div className="ks-page" aria-busy="true"><PageHeader title="Đồ dùng & bảo hành" subtitle="Đang tải đồ dùng của bạn…" /><PaperCard><Skeleton shape="block" height="46px" /></PaperCard><div className="ks-list">{Array.from({ length: 6 }, (_, index) => <PaperCard key={index}><Skeleton shape="block" height="120px" /><Skeleton width="62%" /><Skeleton width="44%" /></PaperCard>)}</div></div>;
}
