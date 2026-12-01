import { notFound } from "next/navigation";

import { requireApiSession } from "@/core/auth/require-api-session";
import { loadTransactionPage } from "@/core/finance/transaction-page";
import {
  Badge,
  Button,
  Notice,
  PageHeader,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";

import { MutationError } from "../../finance-ui";
import {
  CategoryArchiveControl,
  CategoryForm,
  CategoryTileVisual,
} from "../categories-client";
import { CATEGORY_KIND_LABELS, normalizeHexColor } from "../category-helpers";
import "../categories.css";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function CategoryDetailPage({
  params,
  searchParams,
}: PageProps) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const { accessToken, api } = await requireApiSession();
  const [{ categories }, txPage] = await Promise.all([
    api.listCategories(accessToken),
    loadTransactionPage(api, accessToken, { category: id }, 1),
  ]);

  const category = categories.find((item) => item.id === id && !item.deletedAt);
  if (!category) notFound();

  const safeColor = normalizeHexColor(category.color);
  const usageCount = txPage.total;

  return (
    <div className="cat-page">
      <PageHeader
        eyebrow="Phân loại giao dịch"
        title={category.name}
        subtitle={
          category.custom
            ? "Điều chỉnh tên, biểu tượng, phạm vi và màu nhận diện cho danh mục."
            : "Danh mục mặc định của hệ thống. Bạn có thể xem số giao dịch đang sử dụng danh mục này."
        }
        actions={
          <>
            <Button href="/categories" variant="secondary" icon="arrowLeft">
              Về danh mục
            </Button>
            <Button
              href={`/transactions?category=${encodeURIComponent(category.id)}`}
              variant="secondary"
              icon="arrowRight"
            >
              Xem giao dịch
            </Button>
          </>
        }
      />

      <MutationError visible={Boolean(error)} />

      <PaperCard className="cat-detail-summary" serrated ariaLabel="Tổng quan danh mục">
        <div className="cat-detail-summary-left">
          <CategoryTileVisual
            name={category.name}
            kind={category.kind}
            color={safeColor}
            icon={category.icon}
            size="lg"
          />
          <div className="cat-detail-summary-copy">
            <h2>{category.name}</h2>
            <div className="cat-detail-badges">
              <Badge status={category.custom ? "success" : "neutral"}>
                {category.custom ? "Tùy chỉnh" : "Mặc định"}
              </Badge>
              <Badge status="neutral">{CATEGORY_KIND_LABELS[category.kind]}</Badge>
              <span className="cat-color-pill">
                <span
                  className="cat-color-dot"
                  style={{ backgroundColor: safeColor }}
                  aria-hidden="true"
                />
                <span>{safeColor}</span>
              </span>
            </div>
          </div>
        </div>
        <div className="cat-detail-usage">
          <span>Số lần sử dụng</span>
          <strong>{usageCount.toLocaleString("vi-VN")} giao dịch</strong>
        </div>
      </PaperCard>

      {category.custom ? (
        <>
          <CategoryForm mode="edit" category={category} />

          <PaperCard className="cat-archive-card" ariaLabel="Lưu trữ danh mục">
            <SectionHeading title="Lưu trữ danh mục" />
            <CategoryArchiveControl category={category} />
          </PaperCard>
        </>
      ) : (
        <PaperCard className="cat-readonly-card">
          <Notice tone="neutral" title="Danh mục mặc định">
            Danh mục mặc định được giữ cố định để đồng bộ thống kê và mẫu ngân sách. Bạn có thể tạo danh mục tùy chỉnh riêng theo nhu cầu.
          </Notice>
          <div className="cat-readonly-actions">
            <Button href="/categories/new" icon="plus">
              Tạo danh mục tùy chỉnh
            </Button>
            <Button
              href={`/transactions?category=${encodeURIComponent(category.id)}`}
              variant="secondary"
            >
              Xem {usageCount.toLocaleString("vi-VN")} giao dịch liên quan
            </Button>
          </div>
        </PaperCard>
      )}
    </div>
  );
}
