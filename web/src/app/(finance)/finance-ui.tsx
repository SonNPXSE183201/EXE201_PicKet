import { Button, Notice, PageHeader } from "@/core/ui/kit";

export function FinancePageHeader({
  description,
  title,
}: {
  description: string;
  title: string;
}) {
  return (
    <PageHeader
      title={title}
      subtitle={description}
      actions={
        <Button href="/dashboard" variant="secondary">
          Về tổng quan
        </Button>
      }
    />
  );
}

export function MutationError({ visible }: { visible: boolean }) {
  return visible ? (
    <Notice tone="danger">
      Không lưu được thay đổi. Dữ liệu có thể đã được cập nhật trên thiết bị
      khác; hãy tải lại và thử lại.
    </Notice>
  ) : null;
}
