"use client";

import Link, { useLinkStatus } from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { signOut } from "@/app/dashboard/actions";
import { Icon } from "./workspace-icon";
import { UserNotificationMenu } from "./user-notification-menu";
import { AdminWorkspaceShell } from "@/features/admin/components/admin-workspace-shell";
import type { AdminNotice } from "@/features/admin/components/admin-notification-menu";
import "@/features/admin/ui/admin-paper.css";
import "./user-shell.css";

type UserLink = readonly [href: string, label: string, icon: string];

// Same gate as the mobile app: on in development, opt-in for production builds.
const learningEnabled = process.env.NEXT_PUBLIC_LEARNING_ENABLED === "true" || process.env.NODE_ENV !== "production";

const overviewLink: UserLink = ["/dashboard", "Tổng quan", "home"];
const userGroups: { title: string; links: UserLink[] }[] = [
  {
    title: "Tiền của tôi",
    links: [
      ["/transactions", "Giao dịch", "receipt"],
      ["/accounts", "Ví & tài khoản", "wallet"],
      ["/transactions/transfer", "Chuyển tiền", "transfer"],
      ["/reconcile", "Đối soát số dư", "list"],
    ],
  },
  {
    title: "Hoá đơn",
    links: [
      ["/capture", "Lưu hoá đơn mới", "camera"],
      ["/receipts", "Hoá đơn đã lưu", "receipt"],
      ["/review-inbox", "Cần kiểm tra", "alert"],
      ["/bills", "Kỳ thanh toán", "calendar"],
    ],
  },
  {
    title: "Kế hoạch",
    links: [
      ["/budgets", "Túi ngân sách", "wallet"],
      ["/planning", "Kế hoạch tháng", "calendar"],
      ["/subscriptions", "Giao dịch định kỳ", "calendar"],
      ["/forecast", "Dự báo", "chart"],
    ],
  },
  {
    title: "Báo cáo",
    links: [
      ["/insights", "Thống kê", "chart"],
      ["/insights/weekly", "Tổng kết tuần", "calendar"],
      ["/insights/balance", "Quan sát số dư", "trendUp"],
      ["/keepsakes", "Kỷ niệm", "heart"],
      ["/notifications", "Thông báo", "bell"],
    ],
  },
  {
    title: "Quản lý",
    links: [
      ["/categories", "Danh mục", "grid"],
      ["/transactions/bulk", "Quản lý nhiều giao dịch", "list"],
      ["/sync-conflicts", "Kiểm tra đồng bộ", "bolt"],
    ],
  },
  ...(learningEnabled ? [{ title: "Học tập", links: [["/learning", "Học tài chính", "book"] as UserLink] }] : []),
  {
    title: "Tài khoản",
    links: [
      ["/profile", "Cài đặt", "person"],
      ["/billing", "Gói sử dụng", "wallet"],
      ["/security/pin", "Đăng nhập nhanh bằng PIN", "lock"],
      ["/data", "Sao lưu & dữ liệu", "download"],
      ["/help", "Quyền riêng tư & trợ giúp", "help"],
    ],
  },
];
const userLinks = [overviewLink, ...userGroups.flatMap((group) => group.links)];

function matchesUserRoute(pathname: string, href: string) {
  return pathname === href || (href !== "/dashboard" && pathname.startsWith(`${href}/`));
}

function findActiveUserLink(pathname: string) {
  return userLinks
    .filter(([href]) => matchesUserRoute(pathname, href))
    .sort((left, right) => right[0].length - left[0].length)[0];
}

export { Icon } from "./workspace-icon";

function NavigationPending() {
  const { pending } = useLinkStatus();
  return <span className={`ap-nav-pending${pending ? " is-pending" : ""}`} aria-hidden="true" />;
}

function UserNavLink({
  href,
  label,
  current,
  icon,
  onNavigate,
}: {
  href: string;
  label: string;
  current: boolean;
  icon?: string;
  onNavigate: () => void;
}) {
  const [intent, setIntent] = useState(false);
  const warm = () => setIntent(true);
  return (
    <Link
      className="ap-nav-item"
      href={href}
      prefetch={intent ? true : null}
      aria-current={current ? "page" : undefined}
      onMouseEnter={warm}
      onFocus={warm}
      onTouchStart={warm}
      onClick={onNavigate}
    >
      {icon ? <Icon name={icon} /> : null}
      <span>{label}</span>
      <NavigationPending />
    </Link>
  );
}

function formatPlanLabel(plan?: "free" | "plus" | "pro" | null) {
  if (plan === "pro") return "Gói Pro";
  if (plan === "plus") return "Gói Plus";
  if (plan === "free") return "Gói Miễn phí";
  return null;
}

function StandardWorkspaceShell({
  children,
  userEmail,
  userName,
  userAvatar,
  userPlan,
}: {
  children: ReactNode;
  userEmail?: string | null;
  userName?: string | null;
  userAvatar?: string | null;
  userPlan?: "free" | "plus" | "pro" | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const menuRef = useRef<HTMLDetailsElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const mobileSearchRef = useRef<HTMLInputElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [navigationPath, setNavigationPath] = useState(pathname);

  // Reset transient controls before rendering a new route, without committing
  // a second render from an effect. Keep the shell and sidebar groups mounted.
  if (navigationPath !== pathname) {
    setNavigationPath(pathname);
    setDrawerOpen(false);
    setMobileSearchOpen(false);
  }

  const activeLink = findActiveUserLink(pathname);
  const pageLabel = activeLink?.[1] ?? "Không gian cá nhân";
  const initial = (userName?.trim().slice(0, 1) || userEmail?.trim().slice(0, 1) || "P").toLocaleUpperCase("vi-VN");

  useEffect(() => {
    menuRef.current?.removeAttribute("open");
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const drawer = sidebarRef.current;
    const focusable = () => drawer?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    const focusFrame = requestAnimationFrame(() => focusable()?.[0]?.focus());
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        menuButtonRef.current?.focus();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items?.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!drawer?.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
      cancelAnimationFrame(focusFrame);
    };
  }, [drawerOpen]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const updateViewport = () => {
      setIsMobileViewport(media.matches);
      if (!media.matches) setDrawerOpen(false);
    };
    updateViewport();
    media.addEventListener("change", updateViewport);
    return () => media.removeEventListener("change", updateViewport);
  }, []);

  useEffect(() => {
    if (sidebarRef.current) sidebarRef.current.inert = isMobileViewport && !drawerOpen;
  }, [drawerOpen, isMobileViewport]);

  useEffect(() => {
    if (mobileSearchOpen) mobileSearchRef.current?.focus();
  }, [mobileSearchOpen]);

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) {
        menuRef.current?.removeAttribute("open");
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if (event.key === "/" && !typing) {
        event.preventDefault();
        if (isMobileViewport) setMobileSearchOpen(true);
        else mobileSearchRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isMobileViewport]);

  const closeDrawer = () => {
    setDrawerOpen(false);
    if (isMobileViewport) menuButtonRef.current?.focus();
  };
  const navigateFilter = (event: FormEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || !(event.target instanceof HTMLFormElement)) return;
    const form = event.target;
    if (form.method.toLowerCase() !== "get" || (form.target && form.target !== "_self")) return;
    const url = new URL(form.action || window.location.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    if (submitter?.hasAttribute("formaction") || submitter?.hasAttribute("formmethod")) return;
    const query = new URLSearchParams();
    for (const [key, value] of new FormData(form, submitter)) {
      if (typeof value === "string") query.append(key, value);
    }
    url.search = query.toString();
    event.preventDefault();
    router.push(`${url.pathname}${url.search}${url.hash}`);
  };
  const navLink = ([href, label, icon]: UserLink) => (
    <UserNavLink
      key={href}
      href={href}
      label={label}
      icon={icon}
      current={activeLink?.[0] === href}
      onNavigate={closeDrawer}
    />
  );

  return (
    <div className={`workspace workspace-user user-shell ap-shell${pathname === "/dashboard" ? " is-dashboard" : ""}${drawerOpen ? " is-menu-open" : ""}`} onSubmit={navigateFilter}>
      <a className="ap-root ap-skip" href="#workspace-content">Bỏ qua điều hướng</a>
      <div className="ap-root ap-route-progress" role="progressbar" aria-hidden="true" aria-label="Đang tải dữ liệu" />
      <button
        className="ap-scrim user-shell-scrim"
        type="button"
        aria-label="Đóng điều hướng"
        aria-hidden={!drawerOpen}
        tabIndex={drawerOpen ? 0 : -1}
        onClick={closeDrawer}
      />
      <aside
        ref={sidebarRef}
        className="ap-root ap-sidebar user-sidebar"
        id="workspace-sidebar"
        aria-hidden={isMobileViewport && !drawerOpen ? true : undefined}
        aria-label="Điều hướng cá nhân"
      >
        <Link className="ap-brand" href="/dashboard" onClick={closeDrawer}>
          <span className="ap-coin"><img src="/picket-logo-192.png" alt="" width={30} height={30} /></span>
          <span><strong>PicKet</strong><small>Không gian cá nhân</small></span>
        </Link>
        <p className="ap-nav-label">KHÔNG GIAN CÁ NHÂN</p>
        <nav className="ap-nav" aria-label="Tài chính cá nhân">
          <UserNavLink
            href={overviewLink[0]}
            label={overviewLink[1]}
            icon={overviewLink[2]}
            current={activeLink?.[0] === overviewLink[0]}
            onNavigate={closeDrawer}
          />
          {userGroups.map((group) => (
            <details
              className="ap-nav-group"
              key={group.title}
              open={group.links.some(([href]) => href === activeLink?.[0]) || undefined}
            >
              <summary>
                {group.title}
                <Icon name="chevronRight" />
              </summary>
              <div>{group.links.map(navLink)}</div>
            </details>
          ))}
        </nav>
        <div className="ap-security user-sync-status" role="status" aria-label="Trạng thái đồng bộ">
          <p><span className="ap-dot" />Đã đồng bộ</p>
          <small>Cập nhật vừa xong</small>
        </div>
      </aside>

      <div className="workspace-body ap-main">
        <header className="ap-root ap-topbar user-topbar">
          <button
            ref={menuButtonRef}
            className="ap-icon-btn ap-menu-toggle"
            type="button"
            aria-controls="workspace-sidebar"
            aria-expanded={drawerOpen}
            aria-label={drawerOpen ? "Đóng menu" : "Mở menu"}
            onClick={() => setDrawerOpen((open) => !open)}
          >
            <Icon name={drawerOpen ? "close" : "menu"} />
          </button>
          <div className="ap-context">
            <span>PicKet /</span>
            <h1>{pageLabel}</h1>
          </div>
          <form action="/transactions" className={`ap-search user-search${mobileSearchOpen ? " is-open" : ""}`} role="search">
            <Icon name="search" />
            <input className="user-search-input" ref={mobileSearchRef} name="q" type="search" placeholder="Tìm kiếm..." aria-label="Tìm giao dịch" maxLength={160} />
            <kbd className="ap-kbd" aria-hidden="true">/</kbd>
            <button className="user-mobile-search-close" type="button" aria-label="Đóng tìm kiếm" onClick={() => setMobileSearchOpen(false)}>
              <Icon name="close" />
            </button>
          </form>
          <div className="ap-topbar-actions user-account-actions">
            <button
              className="ap-icon-btn user-mobile-search-toggle"
              type="button"
              aria-label={mobileSearchOpen ? "Đóng tìm kiếm" : "Mở tìm kiếm"}
              aria-expanded={mobileSearchOpen}
              onClick={() => setMobileSearchOpen((open) => !open)}
            >
              <Icon name="search" />
            </button>
            <UserNotificationMenu />
            <details
              ref={menuRef}
              className="ap-account user-account"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary aria-label="Mở menu tài khoản">
                {userAvatar ? (
                  <Image src={userAvatar} alt="" width={40} height={40} unoptimized referrerPolicy="no-referrer" />
                ) : (
                  <span className="ap-avatar">{initial}</span>
                )}
                <Icon name="chevronDown" />
              </summary>
              <div className="ap-account-panel user-account-panel">
                <div className="user-account-identity">
                  {userAvatar ? (
                    <Image
                      className="user-account-avatar-img"
                      src={userAvatar}
                      alt=""
                      width={48}
                      height={48}
                      unoptimized
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="ap-avatar" aria-hidden="true">{initial}</span>
                  )}
                  <div>
                    <div className="user-account-name-row">
                      <strong>{userName || "Tài khoản PicKet"}</strong>
                      {formatPlanLabel(userPlan) ? (
                        <span className={`user-plan-badge is-${userPlan}`}>
                          {formatPlanLabel(userPlan)}
                        </span>
                      ) : null}
                    </div>
                    {userEmail ? <small>{userEmail}</small> : null}
                  </div>
                </div>
                <Link href="/profile" aria-current={activeLink?.[0] === "/profile" ? "page" : undefined} onClick={() => menuRef.current?.removeAttribute("open")}>
                  <Icon name="person" />Cài đặt
                  <span className="user-account-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
                </Link>
                <Link href="/billing" aria-current={activeLink?.[0] === "/billing" ? "page" : undefined} onClick={() => menuRef.current?.removeAttribute("open")}>
                  <Icon name="wallet" />Gói sử dụng
                  <span className="user-account-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
                </Link>
                <Link href="/help" aria-current={activeLink?.[0] === "/help" ? "page" : undefined} onClick={() => menuRef.current?.removeAttribute("open")}>
                  <Icon name="help" />Quyền riêng tư &amp; trợ giúp
                  <span className="user-account-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
                </Link>
                <form action={signOut} onSubmit={(event) => {
                  try {
                    if (Object.keys(localStorage).some(key => key.startsWith("picket-web.reconcile.")) && !window.confirm("Có yêu cầu đối soát chưa xác nhận. Đăng xuất sẽ xóa bản tạm trên trình duyệt này. Sau khi đăng nhập lại, hãy kiểm tra giao dịch trước khi đối soát mới. Vẫn đăng xuất?")) { event.preventDefault(); return; }
                    for (const key of Object.keys(localStorage)) if (key.startsWith("picket-web.")) localStorage.removeItem(key);
                  } catch { /* Keep sign-out available when storage is blocked. */ }
                }}>
                  <button className="user-sign-out" type="submit">
                    <Icon name="logout" />Đăng xuất
                    <span className="user-account-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
                  </button>
                </form>
                <p className="user-account-version">PicKet Web</p>
              </div>
            </details>
          </div>
        </header>
        <div id="workspace-content" className="workspace-content user-shell-content" tabIndex={-1}>{children}</div>
      </div>
    </div>
  );
}

export function WorkspaceShell(props: {
  children: ReactNode;
  admin?: boolean;
  adminRole?: string | null;
  adminPermissions?: string[];
  adminEmail?: string | null;
  adminAvatar?: string | null;
  adminNotices?: AdminNotice[];
  adminMfaVerified?: boolean;
  userEmail?: string | null;
  userName?: string | null;
  userAvatar?: string | null;
  userPlan?: "free" | "plus" | "pro" | null;
}) {
  return props.admin ? (
    <AdminWorkspaceShell
      role={props.adminRole ?? null}
      permissions={props.adminPermissions ?? []}
      email={props.adminEmail}
      avatarUrl={props.adminAvatar}
      notices={props.adminNotices ?? []}
      mfaVerified={props.adminMfaVerified}
    >
      {props.children}
    </AdminWorkspaceShell>
  ) : (
    <StandardWorkspaceShell
      userEmail={props.userEmail}
      userName={props.userName}
      userAvatar={props.userAvatar}
      userPlan={props.userPlan}
    >
      {props.children}
    </StandardWorkspaceShell>
  );
}
