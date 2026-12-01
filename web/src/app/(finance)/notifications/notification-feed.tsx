"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { WebReminder } from "@/core/finance/reminders";
import { Button, EmptyState, FilterBar, FilterChip, IconTile, Notice, PaperCard } from "@/core/ui/kit";

type Filter = "all" | "unread" | "read";

function reminderVisual(kind: string) {
  if (kind === "bill") return { icon: "receipt", tone: "peach" as const };
  if (kind === "subscription") return { icon: "calendar", tone: "blue" as const };
  if (kind === "warranty" || kind === "return") return { icon: "shield", tone: "lilac" as const };
  if (kind === "budget") return { icon: "alert", tone: "peach" as const };
  if (kind === "partner") return { icon: "help", tone: "blue" as const };
  return { icon: "bell", tone: "mint" as const };
}

function dateLabel(value: string) {
  return new Date(value).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "numeric", month: "short", year: "numeric" });
}

export function NotificationFeed({ rows, owner, selectedId }: { rows: WebReminder[]; owner: string; selectedId?: string | null }) {
  const [read, setRead] = useState<string[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [message, setMessage] = useState("");
  const key = `picket-web.notifications.${owner}`;

  useEffect(() => {
    Promise.resolve().then(() => {
      try {
        const ids: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
        if (Array.isArray(ids)) setRead(ids.filter((id): id is string => typeof id === "string"));
      } catch {
        setMessage("Không đọc được trạng thái đã xem trên trình duyệt này.");
      }
    });
  }, [key]);

  useEffect(() => {
    if (!selectedId) return;
    const selected = document.getElementById(`notification-${encodeURIComponent(selectedId)}`);
    if (!selected) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    selected.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
    selected.focus({ preventScroll: true });
  }, [selectedId]);

  function persist(ids: string[]) {
    setRead(ids);
    try {
      localStorage.setItem(key, JSON.stringify(ids.slice(-1000)));
      setMessage("");
    } catch {
      setMessage("Đã cập nhật trạng thái trong phiên này, nhưng trình duyệt không lưu được.");
    }
  }

  function mark(id: string) {
    persist([...new Set([...read, id])]);
  }

  function markAll() {
    persist([...new Set([...read, ...rows.map((row) => row.id)])]);
  }

  const unreadCount = useMemo(() => rows.filter((row) => !read.includes(row.id)).length, [read, rows]);
  const visible = rows.filter((row) => filter === "all" || (filter === "read" ? read.includes(row.id) : !read.includes(row.id)));

  return (
    <div className="nt-feed-wrap">
      <FilterBar
        filters={<>
          <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>Tất cả</FilterChip>
          <FilterChip active={filter === "unread"} onClick={() => setFilter("unread")}>Chưa đọc{unreadCount ? ` · ${unreadCount}` : ""}</FilterChip>
          <FilterChip active={filter === "read"} onClick={() => setFilter("read")}>Đã đọc</FilterChip>
        </>}
        actions={<Button variant="ghost" size="sm" disabled={!unreadCount} onClick={markAll}>Đánh dấu tất cả đã đọc</Button>}
      />
      {message ? <Notice tone="warning">{message}</Notice> : null}
      <PaperCard className="nt-feed-card" ariaLabel="Danh sách thông báo">
        {visible.length ? (
          <div className="nt-list">
            {visible.map((row) => {
              const isRead = read.includes(row.id);
              const visual = reminderVisual(row.kind);
              return (
                <article className={`nt-row${isRead ? " is-read" : ""}${selectedId === row.id ? " is-selected" : ""}`} id={`notification-${encodeURIComponent(row.id)}`} key={row.id} tabIndex={-1}>
                  <IconTile icon={visual.icon} tone={visual.tone} />
                  <div className="nt-row-copy">
                    <p className="nt-status">{isRead ? "Đã đọc" : "Chưa đọc"}</p>
                    <h3>{row.title}</h3>
                    {row.body ? <p className="nt-body">{row.body}</p> : null}
                    <Link href={row.href} target={row.external ? "_blank" : undefined} rel={row.external ? "noopener noreferrer" : undefined}>
                      Xem chi tiết{row.external ? " (mở trang bên ngoài)" : ""}
                    </Link>
                  </div>
                  <time className="nt-date" dateTime={row.date}>{dateLabel(row.date)}</time>
                  <div className="nt-row-action">
                    {isRead ? <span className="nt-read-mark" aria-hidden="true">✓</span> : <button type="button" className="nt-mark-read" onClick={() => mark(row.id)}>Đánh dấu đã đọc</button>}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={filter === "read" ? "check" : "bell"}
            title={rows.length === 0 ? "Chưa có thông báo mới" : filter === "unread" ? "Bạn đã đọc hết thông báo" : "Chưa có thông báo đã đọc"}
            description={rows.length === 0 ? "Nhắc việc về hóa đơn, bảo hành và ngân sách sẽ xuất hiện tại đây." : filter === "unread" ? "Các mục mới sẽ xuất hiện khi tài khoản có cập nhật." : "Thông báo bạn đã xem sẽ được lưu trên trình duyệt này."}
          />
        )}
      </PaperCard>
      <p className="nt-footnote">Trạng thái đã đọc được lưu riêng trên trình duyệt này. Nhắc khi đóng trình duyệt và thông báo Android được quản lý trên điện thoại.</p>
    </div>
  );
}
