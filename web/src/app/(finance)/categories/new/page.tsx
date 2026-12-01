import { requireApiSession } from "@/core/auth/require-api-session";
import { Button, PageHeader } from "@/core/ui/kit";

import { MutationError } from "../../finance-ui";
import { CategoryForm } from "../categories-client";
import "../categories.css";

interface PageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function NewCategoryPage({ searchParams }: PageProps) {
  const [, { error }] = await Promise.all([requireApiSession(), searchParams]);

  return (
    <div className="cat-page">
      <PageHeader
        eyebrow="Phân loại giao dịch"
        title="Danh mục mới"
        subtitle="Tạo nhóm riêng để theo dõi thu chi đúng với thói quen của bạn."
        actions={
          <Button href="/categories" variant="secondary" icon="arrowLeft">
            Về danh mục
          </Button>
        }
      />

      <MutationError visible={Boolean(error)} />

      <CategoryForm mode="create" />
    </div>
  );
}
