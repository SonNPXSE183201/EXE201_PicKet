import { requireApiSession } from "@/core/auth/require-api-session";
import { Button, PageHeader } from "@/core/ui/kit";

import { MutationError } from "../finance-ui";
import {
  CategoriesFlashNotice,
  CategoriesWorkspace,
} from "./categories-client";
import "./categories.css";

interface PageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function CategoriesPage({ searchParams }: PageProps) {
  const { accessToken, api } = await requireApiSession();
  const { categories } = await api.listCategories(accessToken);
  const { error } = await searchParams;

  return (
    <div className="cat-page">
      <PageHeader
        eyebrow="Phân loại giao dịch"
        title="Danh mục"
        subtitle="Tạo và sắp xếp danh mục thu/chi dùng chung khi tạo giao dịch và lập túi ngân sách."
        actions={
          <Button href="#new-category" icon="plus">
            Thêm danh mục
          </Button>
        }
      />

      <MutationError visible={Boolean(error)} />
      <CategoriesFlashNotice hasError={Boolean(error)} />

      <CategoriesWorkspace categories={categories} />
    </div>
  );
}
