import Image from "next/image";
import Link from "next/link";
import type { Keepsake } from "@picket/domain";
import { formatVnd } from "@picket/domain";
import { requireApiSession } from "@/core/auth/require-api-session";
import { vietnamDate } from "@/core/finance/overview";
import { Badge, Button, EmptyState, Field, IconTile, Notice, PageHeader, PaperCard, SectionHeading, FilterBar } from "@/core/ui/kit";
import { archiveKeepsake, saveKeepsake } from "./actions";
import { KeepsakeAmountField } from "./amount-field";
import { KeepsakePhotoFields } from "./photo-fields";
import { SubmitButton } from "@/core/ui/submit-button";
import "./keepsakes.css";
import { createClient } from "@/core/supabase/server";

function Fields({ item, owner, idPrefix }: { item?: Keepsake; owner: string; idPrefix: string }) {
  const categories = ["Khác", "Công nghệ", "Trang phục", "Đồ dùng", "Kỷ niệm"];
  if (item?.category && !categories.includes(item.category)) categories.push(item.category);
  return (
    <>
      <input name="id" type="hidden" value={item?.id ?? ""} />
      <input name="version" type="hidden" value={item?.version ?? ""} />
      <div className="ks-form-grid">
        <Field id={`${idPrefix}-title`} label="Tên đồ dùng">
          <input name="title" defaultValue={item?.title} maxLength={160} required />
        </Field>
        <KeepsakeAmountField id={`${idPrefix}-amount`} initialAmount={item?.amount ?? 0} />
        <Field id={`${idPrefix}-purchased`} label="Ngày mua">
          <input name="purchasedAt" type="date" defaultValue={item?.purchasedAt.slice(0, 10) ?? vietnamDate(new Date().toISOString())} required />
        </Field>
        <Field id={`${idPrefix}-category`} label="Nhóm đồ dùng">
          <select name="category" defaultValue={item?.category ?? "Khác"} required>
            {categories.map((category) => <option key={category}>{category}</option>)}
          </select>
        </Field>
        <Field id={`${idPrefix}-warranty`} label="Bảo hành đến">
          <input name="warrantyUntil" type="date" defaultValue={item?.warrantyUntil?.slice(0, 10)} />
        </Field>
        <Field id={`${idPrefix}-return`} label="Đổi trả đến">
          <input name="returnUntil" type="date" defaultValue={item?.returnUntil?.slice(0, 10)} />
        </Field>
        <div className="ks-form-wide">
          <Field id={`${idPrefix}-note`} label="Ghi chú" helper="Tối đa 1.000 ký tự.">
            <textarea name="note" defaultValue={item?.note} maxLength={1000} rows={3} />
          </Field>
        </div>
      </div>
      <KeepsakePhotoFields owner={owner} path={item?.mediaPath} isEdit={!!item} inputId={`${idPrefix}-photo`} />
    </>
  );
}

function dateLabel(value: string | null | undefined) {
  return value ? new Date(value).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "Chưa đặt";
}

export default async function KeepsakesPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; q?: string; view?: string }> }) {
  const { api, accessToken, claims } = await requireApiSession();
  const [{ keepsakes }, query] = await Promise.all([api.listKeepsakes(accessToken), searchParams]);
  const items = keepsakes.filter((item) => !item.deletedAt);
  const client = await createClient();
  const photos = new Map(await Promise.all(items.filter((item) => item.mediaPath).map(async (item) => [
    item.id,
    (await client.storage.from("picket-media").createSignedUrl(item.mediaPath!, 300)).data?.signedUrl,
  ] as const)));
  const errorMessage = query.error === "archive_failed"
    ? "Không thể lưu trữ đồ dùng. Tải lại danh sách rồi thử lại."
    : query.error
      ? "Không thể lưu đồ dùng. Kiểm tra thông tin rồi thử lại."
      : null;
  const search = (query.q ?? "").trim().slice(0, 120);
  const view = query.view === "photos" || query.view === "notes" ? query.view : "all";
  const normalizedSearch = search.toLocaleLowerCase("vi-VN");
  const visibleItems = items.filter((item) => {
    const matchesSearch = !normalizedSearch || [item.title, item.category, item.note].some((value) => value?.toLocaleLowerCase("vi-VN").includes(normalizedSearch));
    const matchesView = view === "all" || (view === "photos" ? Boolean(item.mediaPath) : Boolean(item.note?.trim()));
    return matchesSearch && matchesView;
  });
  const viewHref = (nextView: string) => `/keepsakes?${new URLSearchParams({ ...(search ? { q: search } : {}), view: nextView }).toString()}`;

  return (
    <div className="ks-page">
      <PageHeader title="Đồ dùng & bảo hành" subtitle="Giữ thông tin mua sắm và những mốc bảo hành, đổi trả cần nhớ." actions={<><Button href="#ks-create-form" icon="plus">Lưu mới</Button><Button href="/notifications" variant="secondary" icon="bell">Nhắc việc</Button></>} />
      {errorMessage ? <Notice tone="danger">{errorMessage}</Notice> : null}
      {query.saved ? <Notice tone="success">Đã lưu thay đổi.</Notice> : null}
      <form action="/keepsakes" method="get" className="ks-filter-form">
        <FilterBar
          search={<Field id="keepsake-search" label="Tìm đồ dùng"><input type="search" name="q" defaultValue={search} placeholder="Tên, nhóm hoặc ghi chú" /></Field>}
          filters={<div className="ks-filter-links"><Link className={`uk-chip${view === "all" ? " is-active" : ""}`} href={viewHref("all")} aria-current={view === "all" ? "page" : undefined}>Tất cả</Link><Link className={`uk-chip${view === "photos" ? " is-active" : ""}`} href={viewHref("photos")} aria-current={view === "photos" ? "page" : undefined}>Có ảnh</Link><Link className={`uk-chip${view === "notes" ? " is-active" : ""}`} href={viewHref("notes")} aria-current={view === "notes" ? "page" : undefined}>Có ghi chú</Link></div>}
          actions={<Button type="submit" variant="secondary" size="sm" icon="search">Tìm</Button>}
        />
        <input type="hidden" name="view" value={view} />
      </form>
      <section className="ks-collection" aria-labelledby="ks-collection-heading">
        <SectionHeading title="Đã lưu gần đây" action={<Badge status="neutral">{visibleItems.length} món</Badge>} />
        <h2 id="ks-collection-heading" className="sr-only">Đồ dùng đã lưu gần đây</h2>
        {visibleItems.length ? (
          <div className="ks-list">
            {visibleItems.map((item) => (
              <PaperCard className="ks-item-card" key={item.id}>
                <div className="ks-item-art">
                  {photos.get(item.id) ? <Image unoptimized src={photos.get(item.id)!} alt={`Ảnh ${item.title}`} width={600} height={400} className="ks-photo" /> : <IconTile icon="heart" tone="lilac" />}
                </div>
                <div className="ks-item-title"><h3>{item.title}</h3><strong className="ks-price">{formatVnd(item.amount)}</strong></div>
                <p className="ks-item-date">{dateLabel(item.purchasedAt)}</p>
                <p className="ks-item-meta">{item.note ? "Ghi chú" : "Đồ dùng"} · {item.category || "Chưa phân nhóm"}</p>
                {item.note ? <details className="ks-item-note-details"><summary>Xem ghi chú</summary><p>{item.note}</p></details> : null}
                <div className="ks-item-dates"><span><b>Bảo hành</b>{dateLabel(item.warrantyUntil)}</span><span><b>Đổi trả</b>{dateLabel(item.returnUntil)}</span></div>
                <details className="ks-details">
                  <summary aria-label={`Thao tác với ${item.title}`}>•••</summary>
                  <div className="ks-detail-options">
                    <details>
                      <summary>Chỉnh sửa đồ dùng</summary>
                      <form action={saveKeepsake} className="ks-form ks-edit-form">
                        <Fields item={item} owner={String(claims.sub)} idPrefix={`keepsake-${item.id}`} />
                      </form>
                    </details>
                    <details className="ks-archive-details">
                      <summary>Lưu trữ đồ dùng</summary>
                      <form action={archiveKeepsake} className="ks-archive-form">
                        <input name="id" type="hidden" value={item.id} />
                        <input name="version" type="hidden" value={item.version} />
                        <Field id={`archive-${item.id}`} label="Nhập ARCHIVE để xác nhận"><input name="confirmation" required pattern="ARCHIVE" autoComplete="off" /></Field>
                        <SubmitButton className="uk-button uk-button-danger" pendingLabel="Đang lưu trữ…">Xác nhận lưu trữ</SubmitButton>
                      </form>
                    </details>
                  </div>
                </details>
              </PaperCard>
            ))}
          </div>
        ) : (
          <PaperCard className="ks-empty-card">
            <EmptyState icon="heart" title={items.length ? "Không tìm thấy món đồ phù hợp" : "Chưa có đồ dùng nào"} description={items.length ? "Thử tìm bằng tên khác hoặc xóa bộ lọc." : "Thêm món đồ đầu tiên để dễ tìm lại ngày mua và hạn bảo hành."} action={items.length ? <Button href="/keepsakes" variant="secondary">Xóa bộ lọc</Button> : <Button href="#ks-create-form" variant="secondary">Thêm đồ dùng</Button>} />
          </PaperCard>
        )}
      </section>
      <section className="ks-create-section" id="ks-create-form" aria-labelledby="ks-create-heading">
        <PaperCard className="ks-create-card">
          <SectionHeading title="Lưu đồ dùng mới" />
          <p className="ks-intro">Lưu ngày mua, giá và mốc cần nhớ cho món đồ của bạn.</p>
          <h2 id="ks-create-heading" className="sr-only">Lưu đồ dùng mới</h2>
          <form action={saveKeepsake} className="ks-form">
            <Fields owner={String(claims.sub)} idPrefix="keepsake-new" />
          </form>
        </PaperCard>
      </section>
    </div>
  );
}
