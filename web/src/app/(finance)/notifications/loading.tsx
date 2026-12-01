import { PageHeader, PaperCard, Skeleton } from "@/core/ui/kit";

export default function NotificationsLoading() {
  return <div aria-busy="true"><PageHeader title="Thông báo" subtitle="Đang tải nhắc việc mới nhất…" /><PaperCard><Skeleton width="35%" />{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} shape="block" height="62px" />)}</PaperCard></div>;
}
