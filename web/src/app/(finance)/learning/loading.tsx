import { PageHeader, PaperCard, Skeleton } from "@/core/ui/kit";

export default function LearningLoading() {
  return <div className="learning-page" aria-busy="true"><PageHeader title="Học tài chính" subtitle="Đang chuẩn bị lộ trình học…" /><PaperCard><Skeleton shape="block" height="120px" /><Skeleton shape="block" height="54px" /><Skeleton shape="block" height="54px" /></PaperCard></div>;
}
