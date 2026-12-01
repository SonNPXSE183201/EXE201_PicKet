import { PageHeader, PaperCard, Skeleton } from "@/core/ui/kit";
import "./data.css";

export default function DataLoading() {
  return <div className="data-page" aria-busy="true"><PageHeader title="Sao lưu & dữ liệu" subtitle="Đang kiểm tra dữ liệu tài khoản…" /><PaperCard><Skeleton width="45%" /><Skeleton shape="block" height="125px" /></PaperCard><div className="data-tools-grid"><PaperCard><Skeleton width="50%" /><Skeleton shape="block" height="130px" /></PaperCard><PaperCard><Skeleton width="50%" /><Skeleton shape="block" height="130px" /></PaperCard></div></div>;
}
