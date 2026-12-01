"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { validateDisplayName } from "@/app/onboarding/onboarding-validation";
import { Button, Field, IconTile, Notice } from "@/core/ui/kit";
import { saveProfileAction } from "./actions";
import {
  formatLocaleLabel,
  validateProfileFields,
  type ProfileFieldKey,
  type ProfileFields,
} from "./profile-conflict";

interface ConflictState {
  serverProfile: ProfileFields;
  draft: ProfileFields;
  changedFields: ProfileFieldKey[];
}

export function ProfileEditForm({
  initialProfile,
}: {
  initialProfile: ProfileFields;
}) {
  const router = useRouter();
  const [base, setBase] = useState<ProfileFields>(initialProfile);
  const [displayName, setDisplayName] = useState(initialProfile.displayName);
  const [locale, setLocale] = useState(initialProfile.locale);
  const [timezone, setTimezone] = useState(initialProfile.timezone);
  const [nameTouched, setNameTouched] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<ProfileFieldKey, string>>>(
    {},
  );
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [notice, setNotice] = useState<{
    tone: "success" | "danger";
    text: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  function validateNameInline(value: string) {
    const result = validateDisplayName(value);
    setErrors((current) => ({
      ...current,
      displayName: result.ok ? undefined : result.message,
    }));
  }

  function submitDraft(forceOverwrite: boolean, draftOverride?: ProfileFields) {
    const draft: ProfileFields = draftOverride ?? {
      displayName,
      locale,
      timezone,
    };
    const checked = validateProfileFields(draft);
    if (!checked.ok) {
      setErrors(checked.errors);
      setNotice(null);
      return;
    }

    setErrors({});
    setNotice(null);

    startTransition(async () => {
      try {
        const result = await saveProfileAction({
          base: forceOverwrite && conflict ? conflict.serverProfile : base,
          draft: checked.value,
          forceOverwrite,
        });
        if (result.status === "saved") {
          setBase(result.profile);
          setDisplayName(result.profile.displayName);
          setLocale(result.profile.locale);
          setTimezone(result.profile.timezone);
          setConflict(null);
          setNotice({
            tone: "success",
            text: forceOverwrite
              ? "Đã lưu bản hồ sơ của bạn."
              : "Đã lưu thay đổi hồ sơ.",
          });
          router.refresh();
          return;
        }
        if (result.status === "validation_error") {
          setErrors(result.errors);
          return;
        }
        if (result.status === "conflict") {
          setConflict({
            serverProfile: result.serverProfile,
            draft: result.draft,
            changedFields: result.changedFields,
          });
          return;
        }
        setNotice({ tone: "danger", text: result.message });
      } catch {
        setNotice({
          tone: "danger",
          text: "Không lưu được thay đổi. Kiểm tra kết nối rồi thử lại.",
        });
      }
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNameTouched(true);
    submitDraft(false);
  }

  function applyServerVersion() {
    if (!conflict) return;
    setBase(conflict.serverProfile);
    setDisplayName(conflict.serverProfile.displayName);
    setLocale(conflict.serverProfile.locale);
    setTimezone(conflict.serverProfile.timezone);
    setErrors({});
    setConflict(null);
    setNotice({
      tone: "success",
      text: "Đã áp dụng bản hồ sơ mới nhất đã đồng bộ.",
    });
    router.refresh();
  }

  function keepMyVersion() {
    if (!conflict) return;
    submitDraft(true, conflict.draft);
  }

  const avatarChar = displayName.trim().charAt(0).toUpperCase() || "P";

  return (
    <div className="pf-edit-stack">
      <div className="pf-person-head">
        <span className="pf-avatar" aria-hidden="true">
          {avatarChar}
        </span>
        <div>
          <h2>{displayName.trim() || base.displayName}</h2>
          <p>Thông tin hồ sơ chỉ hiển thị với bạn.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="pf-form" noValidate>
        <Field
          id="profile-display-name"
          label="Tên hiển thị"
          helper="Từ 2 đến 40 ký tự, chỉ gồm chữ cái, khoảng trắng và . ' -"
          error={errors.displayName}
        >
          <input
            value={displayName}
            maxLength={40}
            name="displayName"
            required
            autoComplete="name"
            onChange={(event) => {
              const next = event.currentTarget.value;
              setDisplayName(next);
              if (nameTouched) validateNameInline(next);
            }}
            onBlur={(event) => {
              setNameTouched(true);
              validateNameInline(event.currentTarget.value);
            }}
          />
        </Field>
        <Field id="profile-locale" label="Ngôn ngữ" error={errors.locale}>
          <select
            value={locale}
            name="locale"
            onChange={(event) => setLocale(event.currentTarget.value)}
          >
            <option value="vi-VN">Tiếng Việt</option>
            <option value="en-US">English</option>
          </select>
        </Field>
        <Field id="profile-timezone" label="Múi giờ" error={errors.timezone}>
          <select
            value={timezone}
            name="timezone"
            onChange={(event) => setTimezone(event.currentTarget.value)}
          >
            <option value="Asia/Ho_Chi_Minh">Asia/Ho_Chi_Minh</option>
            <option value="UTC">UTC</option>
          </select>
        </Field>

        <div className="pf-submit-feedback">
          <Button type="submit" disabled={pending}>
            {pending ? "Đang lưu hồ sơ…" : "Lưu hồ sơ"}
          </Button>
          {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
        </div>
      </form>

      {conflict ? (
        <section
          className="pf-conflict-card"
          role="alert"
          aria-labelledby="pf-conflict-title"
        >
          <div className="pf-conflict-head">
            <IconTile icon="alert" tone="peach" />
            <div>
              <h3 id="pf-conflict-title">Có phiên bản dữ liệu khác</h3>
              <p>
                Hồ sơ đã được cập nhật trên thiết bị khác kể từ lúc bạn mở trang
                này. Chọn bản bạn muốn giữ để không ghi đè ngoài ý muốn.
              </p>
            </div>
          </div>

          <div className="pf-conflict-versions">
            <div className="pf-conflict-version">
              <strong>Bản của tôi (trên trình duyệt này)</strong>
              <dl>
                <div>
                  <dt>Tên hiển thị</dt>
                  <dd
                    className={
                      conflict.changedFields.includes("displayName")
                        ? "is-changed"
                        : undefined
                    }
                  >
                    {conflict.draft.displayName}
                  </dd>
                </div>
                <div>
                  <dt>Ngôn ngữ</dt>
                  <dd
                    className={
                      conflict.changedFields.includes("locale")
                        ? "is-changed"
                        : undefined
                    }
                  >
                    {formatLocaleLabel(conflict.draft.locale)}
                  </dd>
                </div>
                <div>
                  <dt>Múi giờ</dt>
                  <dd
                    className={
                      conflict.changedFields.includes("timezone")
                        ? "is-changed"
                        : undefined
                    }
                  >
                    {conflict.draft.timezone}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="pf-conflict-version">
              <strong>Bản mới nhất đã đồng bộ</strong>
              <dl>
                <div>
                  <dt>Tên hiển thị</dt>
                  <dd
                    className={
                      conflict.changedFields.includes("displayName")
                        ? "is-changed"
                        : undefined
                    }
                  >
                    {conflict.serverProfile.displayName}
                  </dd>
                </div>
                <div>
                  <dt>Ngôn ngữ</dt>
                  <dd
                    className={
                      conflict.changedFields.includes("locale")
                        ? "is-changed"
                        : undefined
                    }
                  >
                    {formatLocaleLabel(conflict.serverProfile.locale)}
                  </dd>
                </div>
                <div>
                  <dt>Múi giờ</dt>
                  <dd
                    className={
                      conflict.changedFields.includes("timezone")
                        ? "is-changed"
                        : undefined
                    }
                  >
                    {conflict.serverProfile.timezone}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="pf-conflict-actions">
            <Button
              variant="secondary"
              disabled={pending}
              onClick={applyServerVersion}
            >
              Dùng bản mới
            </Button>
            <Button
              variant="primary"
              disabled={pending}
              onClick={keepMyVersion}
            >
              {pending ? "Đang lưu…" : "Giữ bản của tôi"}
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
