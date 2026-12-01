"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { WebReminder } from "@/core/finance/reminders";
import {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  FilterBar,
  FilterChip,
  IconTile,
  Notice,
  PaperCard,
  SectionHeading,
  Switch,
} from "@/core/ui/kit";
import {
  DEFAULT_REMINDER_SETTINGS,
  REMINDER_TIME_PRESETS,
  isValidTimeOfDay,
  normalizeReminderSettings,
  parseStoredIdList,
  partitionNotificationRows,
  type ReminderCategory,
  type ReminderSettings,
} from "./notification-helpers";

type Filter = "all" | "unread" | "read";

const CATEGORY_OPTIONS: Array<{
  key: ReminderCategory;
  label: string;
  hint: string;
}> = [
  {
    key: "bill",
    label: "Hóa đơn & kỳ thanh toán",
    hint: "Nhắc các hóa đơn sắp đến hạn hoặc quá hạn.",
  },
  {
    key: "subscription",
    label: "Khoản định kỳ",
    hint: "Nhắc gia hạn thuê bao và chi phí lặp lại.",
  },
  {
    key: "budget",
    label: "Túi ngân sách chạm ngưỡng",
    hint: "Cảnh báo khi chi tiêu tháng đạt mức nhắc.",
  },
  {
    key: "keepsake",
    label: "Hạn bảo hành & đổi trả",
    hint: "Nhắc đồ dùng sắp hết hạn đổi trả hoặc bảo hành.",
  },
];

function reminderVisual(kind: string) {
  if (kind === "bill") return { icon: "receipt", tone: "peach" as const };
  if (kind === "subscription") return { icon: "calendar", tone: "blue" as const };
  if (kind === "warranty" || kind === "return") return { icon: "shield", tone: "lilac" as const };
  if (kind === "budget") return { icon: "alert", tone: "peach" as const };
  if (kind === "partner") return { icon: "help", tone: "blue" as const };
  return { icon: "bell", tone: "mint" as const };
}

function reminderSubtitle(row: WebReminder) {
  if (row.body) return row.body;
  if (row.kind === "bill") return "Kiểm tra kỳ thanh toán sắp đến hạn của bạn.";
  if (row.kind === "subscription") return "Nhắc hẹn khoản định kỳ PicKet.";
  if (row.kind === "budget") return "Xem lại tiến độ chi tiêu trong túi ngân sách.";
  if (row.kind === "warranty" || row.kind === "return") return "Kiểm tra chứng từ đồ dùng và hạn bảo hành.";
  return "Mở để xem thông tin chi tiết.";
}

function dateLabel(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function NotificationFeed({
  rows,
  owner,
  selectedId,
}: {
  rows: WebReminder[];
  owner: string;
  selectedId?: string | null;
}) {
  const [read, setRead] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [settings, setSettings] = useState<ReminderSettings>(DEFAULT_REMINDER_SETTINGS);
  const [filter, setFilter] = useState<Filter>("all");
  const [message, setMessage] = useState("");
  const [settingsSaved, setSettingsSaved] = useState("");

  const readKey = `picket-web.notifications.${owner}`;
  const dismissedKey = `picket-web.announcements.dismissed.${owner}`;
  const settingsKey = `picket-web.reminder-settings.${owner}`;

  useEffect(() => {
    Promise.resolve().then(() => {
      try {
        setRead(parseStoredIdList(localStorage.getItem(readKey)));
        setDismissed(parseStoredIdList(localStorage.getItem(dismissedKey)));
        const rawSettings = localStorage.getItem(settingsKey);
        if (rawSettings) {
          setSettings(normalizeReminderSettings(JSON.parse(rawSettings)));
        }
      } catch {
        setMessage("Không đọc được trạng thái thông báo đã lưu trên trình duyệt này.");
      }
    });
  }, [readKey, dismissedKey, settingsKey]);

  useEffect(() => {
    if (!selectedId) return;
    const selected = document.getElementById(`notification-${encodeURIComponent(selectedId)}`);
    if (!selected) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    selected.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
    selected.focus({ preventScroll: true });
  }, [selectedId]);

  function persistRead(ids: string[]) {
    setRead(ids);
    try {
      localStorage.setItem(readKey, JSON.stringify(ids.slice(-1000)));
      setMessage("");
    } catch {
      setMessage("Đã cập nhật trạng thái trong phiên này, nhưng trình duyệt không lưu được.");
    }
  }

  function persistDismissed(ids: string[]) {
    setDismissed(ids);
    try {
      localStorage.setItem(dismissedKey, JSON.stringify(ids.slice(-200)));
    } catch {
      setMessage("Đã ẩn thông báo trong phiên này, nhưng trình duyệt không lưu được.");
    }
  }

  function updateSettings(next: ReminderSettings, note = "Đã lưu cài đặt lịch nhắc trên trình duyệt này.") {
    setSettings(next);
    try {
      localStorage.setItem(settingsKey, JSON.stringify(next));
      setSettingsSaved(note);
    } catch {
      setSettingsSaved("Đã áp dụng trong phiên này, nhưng trình duyệt không lưu được.");
    }
  }

  function toggleCategory(category: ReminderCategory, checked: boolean) {
    updateSettings({
      ...settings,
      categories: {
        ...settings.categories,
        [category]: checked,
      },
    });
  }

  function changeTimeOfDay(nextTime: string) {
    if (!isValidTimeOfDay(nextTime)) return;
    updateSettings(
      { ...settings, timeOfDay: nextTime },
      `Đã cập nhật khung giờ nhắc ưu tiên sang ${nextTime}.`,
    );
  }

  function mark(id: string) {
    persistRead([...new Set([...read, id])]);
  }

  function markAll() {
    persistRead([...new Set([...read, ...rows.map((row) => row.id)])]);
  }

  function dismissAnnouncement(id: string) {
    persistDismissed([...new Set([...dismissed, id])]);
    persistRead([...new Set([...read, id])]);
  }

  function restoreAnnouncements() {
    persistDismissed([]);
  }

  function showAllReminders() {
    updateSettings(
      {
        ...settings,
        enabled: true,
        categories: {
          bill: true,
          subscription: true,
          budget: true,
          keepsake: true,
        },
      },
      "Đã bật hiển thị tất cả nhóm nhắc việc.",
    );
  }

  const { announcements, reminders, hiddenCount } = useMemo(
    () => partitionNotificationRows(rows, settings),
    [rows, settings],
  );

  const visibleAnnouncements = useMemo(
    () => announcements.filter((item) => !dismissed.includes(item.id)),
    [announcements, dismissed],
  );
  const dismissedAnnouncementCount = announcements.length - visibleAnnouncements.length;

  const unreadCount = useMemo(
    () => reminders.filter((row) => !read.includes(row.id)).length,
    [read, reminders],
  );
  const totalUnreadCount = useMemo(
    () => rows.filter((row) => !read.includes(row.id)).length,
    [read, rows],
  );

  const visibleReminders = reminders.filter(
    (row) =>
      filter === "all" ||
      (filter === "read" ? read.includes(row.id) : !read.includes(row.id)),
  );

  return (
    <div className="nt-layout">
      {announcements.length > 0 ? (
        <section className="nt-announcements" aria-labelledby="nt-announcements-heading">
          <div className="nt-section-head">
            <div>
              <p className="uk-eyebrow">Thông báo từ PicKet</p>
              <h2 id="nt-announcements-heading">Hộp thư hệ thống</h2>
            </div>
            {dismissedAnnouncementCount > 0 ? (
              <Button variant="ghost" size="sm" onClick={restoreAnnouncements}>
                Hiện lại {dismissedAnnouncementCount} thông báo đã ẩn
              </Button>
            ) : null}
          </div>
          {visibleAnnouncements.length > 0 ? (
            <div className="nt-announcement-list">
              {visibleAnnouncements.map((item) => {
                const isMaintenance = item.id.startsWith("maintenance:");
                const isRead = read.includes(item.id);
                return (
                  <article
                    key={item.id}
                    id={`notification-${encodeURIComponent(item.id)}`}
                    tabIndex={-1}
                    className={`nt-announcement-card${isMaintenance ? " is-warning" : ""}${selectedId === item.id ? " is-selected" : ""}`}
                  >
                    <div className="nt-announcement-top">
                      <Badge status={isMaintenance ? "warning" : "neutral"}>
                        {isMaintenance ? "Lưu ý hệ thống" : "Từ PicKet"}
                      </Badge>
                      <time className="nt-date" dateTime={item.date}>
                        {dateLabel(item.date)}
                      </time>
                    </div>
                    <h3>{item.title}</h3>
                    {item.body ? <p>{item.body}</p> : null}
                    <div className="nt-announcement-actions">
                      {item.href && item.href !== "/notifications" ? (
                        <Link
                          className="uk-button uk-button-secondary uk-button-sm"
                          href={item.href}
                          target={item.external ? "_blank" : undefined}
                          rel={item.external ? "noopener noreferrer" : undefined}
                          onClick={() => mark(item.id)}
                        >
                          Xem chi tiết{item.external ? " ↗" : ""}
                        </Link>
                      ) : null}
                      {!isRead ? (
                        <Button variant="ghost" size="sm" onClick={() => mark(item.id)}>
                          Đánh dấu đã đọc
                        </Button>
                      ) : (
                        <span className="nt-inline-read">Đã đọc</span>
                      )}
                      {!isMaintenance ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => dismissAnnouncement(item.id)}
                          ariaLabel={`Ẩn thông báo ${item.title}`}
                        >
                          Ẩn
                        </Button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <PaperCard className="nt-announcement-empty">
              <p>Bạn đã ẩn toàn bộ thông báo hệ thống hiện tại.</p>
              <Button variant="secondary" size="sm" onClick={restoreAnnouncements}>
                Xem lại thông báo
              </Button>
            </PaperCard>
          )}
        </section>
      ) : null}

      <PaperCard className="nt-settings-card" ariaLabel="Cài đặt lịch nhắc">
        <div className="nt-settings-header">
          <div>
            <SectionHeading title="Lịch nhắc thông minh" />
            <p className="nt-settings-sub">
              Chọn các nhóm nhắc việc và khung giờ ưu tiên hiển thị trong hộp thư web.
            </p>
          </div>
          <Switch
            id="nt-reminders-master"
            label={settings.enabled ? "Đang bật" : "Đang tắt"}
            checked={settings.enabled}
            onChange={(event) =>
              updateSettings(
                { ...settings, enabled: event.currentTarget.checked },
                event.currentTarget.checked
                  ? "Đã bật lịch nhắc trên trình duyệt này."
                  : "Đã tạm ẩn các nhắc việc cá nhân trên trình duyệt này.",
              )
            }
          />
        </div>

        <Notice tone="neutral">
          Trình duyệt web không thể gửi thông báo đẩy (push) của hệ điều hành khi bạn đóng trang.
          Các tùy chọn này lưu riêng trên trình duyệt; để nhận thông báo đẩy theo lịch, hãy bật
          Lịch nhắc thông minh trên ứng dụng PicKet Android.
        </Notice>

        <div className={`nt-settings-body${settings.enabled ? "" : " is-muted"}`}>
          <div className="nt-category-grid" role="group" aria-label="Loại nhắc việc">
            {CATEGORY_OPTIONS.map((item) => (
              <div className="nt-category-item" key={item.key}>
                <Checkbox
                  id={`nt-cat-${item.key}`}
                  label={item.label}
                  checked={settings.enabled && settings.categories[item.key]}
                  onChange={(event) => {
                    if (!settings.enabled && event.currentTarget.checked) {
                      updateSettings({
                        ...settings,
                        enabled: true,
                        categories: { ...settings.categories, [item.key]: true },
                      });
                    } else {
                      toggleCategory(item.key, event.currentTarget.checked);
                    }
                  }}
                />
                <small>{item.hint}</small>
              </div>
            ))}
          </div>

          <div className="nt-time-row">
            <div className="uk-field nt-time-field">
              <label htmlFor="nt-reminder-time">Khung giờ nhắc trong ngày</label>
              <input
                id="nt-reminder-time"
                type="time"
                className="uk-input"
                value={settings.timeOfDay}
                disabled={!settings.enabled}
                onChange={(event) => changeTimeOfDay(event.currentTarget.value)}
              />
            </div>
            <div className="nt-time-presets" role="group" aria-label="Chọn nhanh khung giờ">
              {REMINDER_TIME_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`uk-chip${settings.timeOfDay === preset ? " is-active" : ""}`}
                  aria-pressed={settings.timeOfDay === preset}
                  disabled={!settings.enabled}
                  onClick={() => changeTimeOfDay(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
          {settingsSaved ? (
            <p className="nt-settings-saved" role="status">
              {settingsSaved}
            </p>
          ) : null}
        </div>
      </PaperCard>

      <div className="nt-feed-wrap">
        <div className="nt-section-intro">
          <p className="uk-eyebrow">Hộp thư của bạn</p>
          <h2>Thông báo mới nhất</h2>
          <p>
            Bạn có thể mở từng thông báo để xem chi tiết. Giờ nhắc ưu tiên hiện tại:{" "}
            <strong>{settings.timeOfDay}</strong>.
          </p>
        </div>

        <FilterBar
          filters={
            <>
              <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
                Tất cả
              </FilterChip>
              <FilterChip active={filter === "unread"} onClick={() => setFilter("unread")}>
                Chưa đọc{unreadCount ? ` · ${unreadCount}` : ""}
              </FilterChip>
              <FilterChip active={filter === "read"} onClick={() => setFilter("read")}>
                Đã đọc
              </FilterChip>
            </>
          }
          actions={
            <Button
              variant="ghost"
              size="sm"
              disabled={!totalUnreadCount}
              onClick={markAll}
            >
              Đánh dấu tất cả đã đọc
            </Button>
          }
        />

        {message ? <Notice tone="warning">{message}</Notice> : null}

        {hiddenCount > 0 ? (
          <div className="nt-hidden-bar" role="status">
            <span>
              Đang ẩn {hiddenCount} nhắc việc theo cài đặt lịch nhắc của bạn.
            </span>
            <Button variant="ghost" size="sm" onClick={showAllReminders}>
              Hiện tất cả
            </Button>
          </div>
        ) : null}

        <PaperCard className="nt-feed-card" ariaLabel="Danh sách thông báo">
          {visibleReminders.length ? (
            <div className="nt-list">
              {visibleReminders.map((row) => {
                const isRead = read.includes(row.id);
                const visual = reminderVisual(row.kind);
                return (
                  <article
                    className={`nt-row${isRead ? " is-read" : ""}${selectedId === row.id ? " is-selected" : ""}`}
                    id={`notification-${encodeURIComponent(row.id)}`}
                    key={row.id}
                    tabIndex={-1}
                  >
                    <IconTile icon={visual.icon} tone={visual.tone} />
                    <div className="nt-row-copy">
                      <p className="nt-status">{isRead ? "Đã đọc" : "Chưa đọc"}</p>
                      <h3>{row.title}</h3>
                      <p className="nt-body">{reminderSubtitle(row)}</p>
                      <Link
                        href={row.href}
                        target={row.external ? "_blank" : undefined}
                        rel={row.external ? "noopener noreferrer" : undefined}
                        onClick={() => mark(row.id)}
                      >
                        Xem chi tiết{row.external ? " (mở trang bên ngoài)" : ""}
                      </Link>
                    </div>
                    <time className="nt-date" dateTime={row.date}>
                      {dateLabel(row.date)}
                    </time>
                    <div className="nt-row-action">
                      {isRead ? (
                        <span className="nt-read-mark" aria-label="Đã đọc" title="Đã đọc">
                          ✓
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="nt-mark-read"
                            onClick={() => mark(row.id)}
                          >
                            Đánh dấu đã đọc
                          </button>
                          <span className="nt-unread-dot" aria-hidden="true" />
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={filter === "read" ? "check" : "bell"}
              title={
                hiddenCount > 0 && reminders.length === 0
                  ? "Các nhóm nhắc việc đang được tắt"
                  : reminders.length === 0
                    ? "Chưa có thông báo mới"
                    : filter === "unread"
                      ? "Bạn đã đọc hết thông báo"
                      : "Chưa có thông báo đã đọc"
              }
              description={
                hiddenCount > 0 && reminders.length === 0
                  ? `Có ${hiddenCount} nhắc việc đang ẩn theo cài đặt ở trên.`
                  : reminders.length === 0
                    ? "Nhắc hạn hóa đơn, bảo hành và túi ngân sách sắp chạm hạn mức sẽ xuất hiện tại đây."
                    : filter === "unread"
                      ? "Các mục mới sẽ xuất hiện khi tài khoản có cập nhật."
                      : "Thông báo bạn đã xem sẽ được lưu trên trình duyệt này."
              }
              action={
                hiddenCount > 0 && reminders.length === 0 ? (
                  <Button variant="secondary" size="sm" onClick={showAllReminders}>
                    Bật lại tất cả nhắc việc
                  </Button>
                ) : undefined
              }
            />
          )}
        </PaperCard>
        <p className="nt-footnote">
          Trạng thái đã đọc và tùy chọn lịch nhắc được lưu riêng trên trình duyệt này. Thông báo đẩy Android được quản lý trực tiếp trên điện thoại.
        </p>
      </div>
    </div>
  );
}
