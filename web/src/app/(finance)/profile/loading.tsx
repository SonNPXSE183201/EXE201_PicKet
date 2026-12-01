import { PageHeader, PaperCard, Skeleton } from "@/core/ui/kit";

export default function ProfileLoading() {
  return <div className="pf-page" aria-busy="true"><PageHeader title="Hồ sơ của bạn" subtitle="Đang tải thông tin tài khoản…" /><div className="pf-main-grid"><PaperCard><Skeleton shape="circle" /><Skeleton width="55%" />{Array.from({ length: 3 }, (_, index) => <Skeleton key={index} shape="block" />)}</PaperCard><PaperCard><Skeleton width="50%" /><Skeleton shape="block" height="120px" /></PaperCard></div></div>;
}
