"use client";

import Image from "next/image";
import type {
  ChangeEvent,
  FormEvent,
  KeyboardEvent,
  ReactNode,
} from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { completeOnboarding } from "./actions";
import {
  ONBOARDING_CURRENCIES,
  ONBOARDING_GOALS,
  ONBOARDING_PERSONAS,
  caretIndexForDigits,
  currencySymbolFor,
  formatBalanceDigits,
  normalizeOnboardingText,
  sanitizeBalanceDigits,
  validateDisplayName,
  validateOpeningBalance,
  validateWalletName,
  type OnboardingCurrency,
  type OnboardingGoal,
  type OnboardingPersona,
} from "./onboarding-validation";

const TOTAL_STEPS = 8;

const personaOptions: ReadonlyArray<{
  value: OnboardingPersona;
  hint: string;
  icon: IconName;
}> = [
  { value: "Đi làm", hint: "Lương định kỳ & chi tiêu hằng ngày", icon: "briefcase" },
  { value: "Sinh viên", hint: "Học phí, sinh hoạt & khoản phụ", icon: "book" },
  { value: "Tự do", hint: "Thu nhập linh hoạt theo dự án", icon: "sparkles" },
  { value: "Gia đình", hint: "Ngân sách chung & hóa đơn nhà", icon: "home" },
];

const goalOptions: ReadonlyArray<{
  value: OnboardingGoal;
  hint: string;
  icon: IconName;
}> = [
  {
    value: "Hiểu chi tiêu",
    hint: "Nhìn rõ tiền đi đâu theo từng nhóm và từng tuần.",
    icon: "chart",
  },
  {
    value: "Tiết kiệm",
    hint: "Đặt hạn mức hợp lý và dành riêng khoản tích lũy.",
    icon: "coins",
  },
  {
    value: "Quản lý hóa đơn",
    hint: "Quét hóa đơn nhanh, lưu ảnh và theo dõi khoản định kỳ.",
    icon: "receipt",
  },
];

const currencyOptions: ReadonlyArray<{
  value: OnboardingCurrency;
  title: string;
  hint: string;
  symbol: string;
}> = [
  { value: "VND", title: "VND", hint: "Đồng Việt Nam", symbol: "₫" },
  { value: "USD", title: "USD", hint: "Đô la Mỹ", symbol: "$" },
];

const walletSuggestions = ["Tiền mặt", "Ngân hàng", "Ví điện tử"] as const;

const balancePresetsByCurrency: Record<OnboardingCurrency, readonly string[]> = {
  VND: ["0", "500000", "1000000", "5000000"],
  USD: ["0", "100", "500", "1000"],
};

const stepEyebrows = [
  "Chào mừng đến với PicKet",
  "Hồ sơ cá nhân",
  "Nhịp sống",
  "Mục tiêu",
  "Đơn vị tiền tệ",
  "Ví đầu tiên",
  "Số dư ban đầu",
  "Hoàn tất thiết lập",
] as const;

type IconName =
  | "user"
  | "wallet"
  | "banknote"
  | "briefcase"
  | "book"
  | "sparkles"
  | "home"
  | "chart"
  | "coins"
  | "receipt"
  | "check"
  | "chevronRight"
  | "chevronLeft"
  | "shield";

export function OnboardingFlow() {
  const [step, setStep] = useState(0);
  const [displayName, setDisplayName] = useState("");
  const [persona, setPersona] = useState<OnboardingPersona>(
    ONBOARDING_PERSONAS[0],
  );
  const [goal, setGoal] = useState<OnboardingGoal>(ONBOARDING_GOALS[0]);
  const [currencyCode, setCurrencyCode] = useState<OnboardingCurrency>(
    ONBOARDING_CURRENCIES[0],
  );
  const [walletName, setWalletName] = useState("Tiền mặt");
  const [openingBalance, setOpeningBalance] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const displayNameRef = useRef<HTMLInputElement>(null);
  const walletNameRef = useRef<HTMLInputElement>(null);
  const balanceRef = useRef<HTMLInputElement>(null);
  const pendingCaretRef = useRef<number | null>(null);

  const formattedBalance = formatBalanceDigits(openingBalance);
  const currencySymbol = currencySymbolFor(currencyCode);
  const balancePresets = balancePresetsByCurrency[currencyCode];

  useEffect(() => {
    if (step === 1) {
      displayNameRef.current?.focus();
    } else if (step === 5) {
      walletNameRef.current?.focus();
    } else if (step === 6) {
      balanceRef.current?.focus();
    }
  }, [step]);

  useLayoutEffect(() => {
    const caret = pendingCaretRef.current;
    if (caret === null) return;
    pendingCaretRef.current = null;
    const input = balanceRef.current;
    if (input && document.activeElement === input) {
      input.setSelectionRange(caret, caret);
    }
  }, [formattedBalance]);

  function goBack() {
    if (busy || step === 0) return;
    setMessage(null);
    setStep((current) => Math.max(0, current - 1));
  }

  function handleBalanceChange(event: ChangeEvent<HTMLInputElement>) {
    setMessage(null);
    const input = event.target;
    const rawValue = input.value;
    const selectionStart = input.selectionStart ?? rawValue.length;
    const digitsBeforeCaret = rawValue
      .slice(0, selectionStart)
      .replace(/[^0-9]/g, "").length;
    const nextDigits = sanitizeBalanceDigits(rawValue);
    const nextFormatted = formatBalanceDigits(nextDigits);
    const targetDigitCount = Math.min(digitsBeforeCaret, nextDigits.length);
    const nextCaret = caretIndexForDigits(nextFormatted, targetDigitCount);

    if (nextDigits === openingBalance) {
      window.requestAnimationFrame(() => {
        if (balanceRef.current && document.activeElement === balanceRef.current) {
          balanceRef.current.setSelectionRange(nextCaret, nextCaret);
        }
      });
      return;
    }

    pendingCaretRef.current = nextCaret;
    setOpeningBalance(nextDigits);
  }

  function handleBalanceKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Backspace") return;
    const input = event.currentTarget;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? 0;
    if (start !== end || start <= 0) return;
    if (input.value[start - 1] !== ".") return;

    event.preventDefault();
    setMessage(null);
    const digitsBeforeCaret = input.value
      .slice(0, start)
      .replace(/[^0-9]/g, "").length;
    if (digitsBeforeCaret <= 0) return;

    const nextDigits = sanitizeBalanceDigits(
      openingBalance.slice(0, digitsBeforeCaret - 1) +
        openingBalance.slice(digitsBeforeCaret),
    );
    const nextFormatted = formatBalanceDigits(nextDigits);
    const targetDigitCount = Math.min(
      Math.max(0, digitsBeforeCaret - 1),
      nextDigits.length,
    );
    pendingCaretRef.current = caretIndexForDigits(
      nextFormatted,
      targetDigitCount,
    );
    setOpeningBalance(nextDigits);
  }

  function pickBalancePreset(digits: string) {
    setMessage(null);
    const nextFormatted = formatBalanceDigits(digits);
    pendingCaretRef.current = nextFormatted.length;
    setOpeningBalance(digits);
    balanceRef.current?.focus();
  }

  async function next() {
    if (busy) return;
    setMessage(null);

    if (step === 1) {
      const result = validateDisplayName(displayName);
      if (!result.ok) {
        setMessage(result.message);
        displayNameRef.current?.focus();
        return;
      }
      setDisplayName(result.value);
    }

    if (step === 5) {
      const result = validateWalletName(walletName);
      if (!result.ok) {
        setMessage(result.message);
        walletNameRef.current?.focus();
        return;
      }
      setWalletName(result.value);
    }

    if (step === 6) {
      const result = validateOpeningBalance(openingBalance);
      if (!result.ok) {
        setMessage(result.message);
        balanceRef.current?.focus();
        return;
      }
    }

    if (step === TOTAL_STEPS - 1 && !accepted) {
      setMessage("Bạn cần xác nhận chính sách dữ liệu.");
      return;
    }

    if (step < TOTAL_STEPS - 1) {
      setStep((current) => current + 1);
      return;
    }

    const nameCheck = validateDisplayName(displayName);
    if (!nameCheck.ok) {
      setStep(1);
      setMessage(nameCheck.message);
      return;
    }
    const walletCheck = validateWalletName(walletName);
    if (!walletCheck.ok) {
      setStep(5);
      setMessage(walletCheck.message);
      return;
    }
    const balanceCheck = validateOpeningBalance(openingBalance);
    if (!balanceCheck.ok) {
      setStep(6);
      setMessage(balanceCheck.message);
      return;
    }

    setBusy(true);
    try {
      const result = await completeOnboarding({
        displayName: nameCheck.value,
        persona,
        goal,
        currencyCode,
        walletName: walletCheck.value,
        openingBalance: balanceCheck.value,
      });

      if (!result.ok) {
        setMessage(result.message);
        setBusy(false);
        return;
      }

      // Full document navigation guarantees a fresh /dashboard render after
      // server cache invalidation and clears any stale client Router Cache.
      window.location.replace("/dashboard");
    } catch {
      setMessage("Chưa tạo được hồ sơ. Kiểm tra kết nối và thử lại.");
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void next();
  }

  const normalizedName = normalizeOnboardingText(displayName) || "bạn";
  const normalizedWallet = normalizeOnboardingText(walletName) || "Tiền mặt";
  const summaryBalance = formattedBalance || "0";

  return (
    <div className="onboarding-page">
      <div className="onboarding-chrome">
        <header className="onboarding-topbar">
          <div className="onboarding-brand">
            <span className="onboarding-brand-badge" aria-hidden="true">
              <Image
                alt=""
                height={32}
                priority
                src="/picket-logo-192.png"
                width={32}
              />
            </span>
            <span className="onboarding-brand-name">PicKet</span>
          </div>
          <span className="onboarding-step-counter">
            BƯỚC {step + 1} / {TOTAL_STEPS}
          </span>
        </header>

        <div
          aria-label={`Tiến độ thiết lập: bước ${step + 1} trên ${TOTAL_STEPS}`}
          aria-valuemax={TOTAL_STEPS}
          aria-valuemin={1}
          aria-valuenow={step + 1}
          className="onboarding-progress"
          role="progressbar"
        >
          <span style={{ width: `${((step + 1) / TOTAL_STEPS) * 100}%` }} />
        </div>
      </div>

      <main className="onboarding-main" id="main-content">
        <form
          className="onboarding-card"
          noValidate
          onSubmit={handleSubmit}
        >
          <p className="onboarding-eyebrow">{stepEyebrows[step]}</p>

          {step === 0 && (
            <StepContent
              copy="PicKet giúp bạn quét hóa đơn, hiểu dòng tiền và xây thói quen tài chính tốt hơn."
              title="Giữ từng chi tiêu. Gom từng kỷ niệm."
            >
              <div className="onboarding-hero-art" aria-hidden="true">
                <Image
                  alt=""
                  className="onboarding-hero-img"
                  height={164}
                  priority
                  src="/paper/money-bloom-scene-v1.webp"
                  width={236}
                />
              </div>
              <ul className="onboarding-highlights" aria-label="Điểm nổi bật">
                <li>
                  <OnboardingIcon name="receipt" />
                  <span>Quét hóa đơn nhanh</span>
                </li>
                <li>
                  <OnboardingIcon name="chart" />
                  <span>Hiểu dòng tiền rõ</span>
                </li>
                <li>
                  <OnboardingIcon name="shield" />
                  <span>Đồng bộ an toàn</span>
                </li>
              </ul>
            </StepContent>
          )}

          {step === 1 && (
            <StepContent
              copy="Tên này chỉ dùng để cá nhân hóa trải nghiệm."
              title="Mình gọi bạn là gì?"
            >
              <div className="onboarding-field-group">
                <label
                  className="onboarding-label"
                  htmlFor="onboarding-display-name"
                >
                  Tên hiển thị
                </label>
                <div
                  className={
                    message
                      ? "onboarding-field is-invalid"
                      : "onboarding-field"
                  }
                >
                  <span className="onboarding-field-icon" aria-hidden="true">
                    <OnboardingIcon name="user" />
                  </span>
                  <input
                    aria-describedby={
                      message
                        ? "onboarding-display-name-error"
                        : "onboarding-display-name-hint"
                    }
                    aria-invalid={Boolean(message)}
                    autoComplete="name"
                    className="onboarding-input"
                    id="onboarding-display-name"
                    maxLength={40}
                    onChange={(event) => {
                      setMessage(null);
                      setDisplayName(event.target.value);
                    }}
                    placeholder="Ví dụ: Minh Anh"
                    ref={displayNameRef}
                    type="text"
                    value={displayName}
                  />
                </div>
                {message ? (
                  <p
                    className="onboarding-field-error"
                    id="onboarding-display-name-error"
                    role="alert"
                  >
                    {message}
                  </p>
                ) : (
                  <p
                    className="onboarding-field-hint"
                    id="onboarding-display-name-hint"
                  >
                    Từ 2 đến 40 ký tự, chỉ gồm chữ cái, khoảng trắng và ký tự .
                    &apos; -
                  </p>
                )}
              </div>
            </StepContent>
          )}

          {step === 2 && (
            <StepContent
              copy="Chọn nhóm gần nhất với hoàn cảnh hiện tại."
              title="Nhịp sống của bạn"
            >
              <div
                aria-label="Nhịp sống"
                className="choice-grid"
                role="group"
              >
                {personaOptions.map((option) => {
                  const selected = option.value === persona;
                  return (
                    <button
                      aria-pressed={selected}
                      className={
                        selected ? "choice-button selected" : "choice-button"
                      }
                      key={option.value}
                      onClick={() => {
                        setMessage(null);
                        setPersona(option.value);
                      }}
                      type="button"
                    >
                      <span className="choice-icon" aria-hidden="true">
                        <OnboardingIcon name={option.icon} />
                      </span>
                      <span className="choice-copy">
                        <strong>{option.value}</strong>
                        <small>{option.hint}</small>
                      </span>
                      <span className="choice-check" aria-hidden="true">
                        {selected && <OnboardingIcon name="check" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </StepContent>
          )}

          {step === 3 && (
            <StepContent
              copy="PicKet sẽ ưu tiên thông tin liên quan tới mục tiêu này."
              title="Mục tiêu chính"
            >
              <div
                aria-label="Mục tiêu chính"
                className="choice-grid choice-grid--stack"
                role="group"
              >
                {goalOptions.map((option) => {
                  const selected = option.value === goal;
                  return (
                    <button
                      aria-pressed={selected}
                      className={
                        selected ? "choice-button selected" : "choice-button"
                      }
                      key={option.value}
                      onClick={() => {
                        setMessage(null);
                        setGoal(option.value);
                      }}
                      type="button"
                    >
                      <span className="choice-icon" aria-hidden="true">
                        <OnboardingIcon name={option.icon} />
                      </span>
                      <span className="choice-copy">
                        <strong>{option.value}</strong>
                        <small>{option.hint}</small>
                      </span>
                      <span className="choice-check" aria-hidden="true">
                        {selected && <OnboardingIcon name="check" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </StepContent>
          )}

          {step === 4 && (
            <StepContent
              copy="Bạn có thể thay đổi lựa chọn này sau."
              title="Đơn vị tiền tệ"
            >
              <div
                aria-label="Đơn vị tiền tệ"
                className="choice-grid"
                role="group"
              >
                {currencyOptions.map((option) => {
                  const selected = option.value === currencyCode;
                  return (
                    <button
                      aria-pressed={selected}
                      className={
                        selected ? "choice-button selected" : "choice-button"
                      }
                      key={option.value}
                      onClick={() => {
                        setMessage(null);
                        setCurrencyCode(option.value);
                      }}
                      type="button"
                    >
                      <span
                        className="choice-icon choice-icon--symbol"
                        aria-hidden="true"
                      >
                        {option.symbol}
                      </span>
                      <span className="choice-copy">
                        <strong>{option.title}</strong>
                        <small>{option.hint}</small>
                      </span>
                      <span className="choice-check" aria-hidden="true">
                        {selected && <OnboardingIcon name="check" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </StepContent>
          )}

          {step === 5 && (
            <StepContent
              copy="Ví có thể là tiền mặt, tài khoản ngân hàng hoặc quỹ riêng."
              title="Tạo ví đầu tiên"
            >
              <div className="onboarding-field-group">
                <label
                  className="onboarding-label"
                  htmlFor="onboarding-wallet-name"
                >
                  Tên ví
                </label>
                <div
                  className={
                    message
                      ? "onboarding-field is-invalid"
                      : "onboarding-field"
                  }
                >
                  <span className="onboarding-field-icon" aria-hidden="true">
                    <OnboardingIcon name="wallet" />
                  </span>
                  <input
                    aria-describedby={
                      message
                        ? "onboarding-wallet-name-error"
                        : "onboarding-wallet-name-hint"
                    }
                    aria-invalid={Boolean(message)}
                    autoComplete="off"
                    className="onboarding-input"
                    id="onboarding-wallet-name"
                    maxLength={40}
                    onChange={(event) => {
                      setMessage(null);
                      setWalletName(event.target.value);
                    }}
                    placeholder="Ví dụ: Tiền mặt, Ngân hàng"
                    ref={walletNameRef}
                    type="text"
                    value={walletName}
                  />
                </div>
                {message ? (
                  <p
                    className="onboarding-field-error"
                    id="onboarding-wallet-name-error"
                    role="alert"
                  >
                    {message}
                  </p>
                ) : (
                  <p
                    className="onboarding-field-hint"
                    id="onboarding-wallet-name-hint"
                  >
                    Gợi ý nhanh hoặc tự đặt tên ví theo cách bạn dùng.
                  </p>
                )}
                <div
                  aria-label="Gợi ý tên ví"
                  className="onboarding-chips"
                  role="group"
                >
                  {walletSuggestions.map((suggestion) => {
                    const active =
                      normalizeOnboardingText(walletName) === suggestion;
                    return (
                      <button
                        aria-pressed={active}
                        className={
                          active
                            ? "onboarding-chip is-active"
                            : "onboarding-chip"
                        }
                        key={suggestion}
                        onClick={() => {
                          setMessage(null);
                          setWalletName(suggestion);
                          walletNameRef.current?.focus();
                        }}
                        type="button"
                      >
                        {suggestion}
                      </button>
                    );
                  })}
                </div>
              </div>
            </StepContent>
          )}

          {step === 6 && (
            <StepContent
              copy="Nhập số dư để báo cáo bắt đầu đúng từ hôm nay."
              title="Số dư hiện tại"
            >
              <div className="onboarding-field-group">
                <label
                  className="onboarding-label"
                  htmlFor="onboarding-opening-balance"
                >
                  Số dư ban đầu ({currencyCode})
                </label>
                <div
                  className={
                    message
                      ? "onboarding-field onboarding-field--money is-invalid"
                      : "onboarding-field onboarding-field--money"
                  }
                >
                  <span className="onboarding-field-icon" aria-hidden="true">
                    <OnboardingIcon name="banknote" />
                  </span>
                  <input
                    aria-describedby={
                      message
                        ? "onboarding-opening-balance-error"
                        : "onboarding-opening-balance-hint"
                    }
                    aria-invalid={Boolean(message)}
                    autoComplete="off"
                    className="onboarding-input onboarding-input--money"
                    id="onboarding-opening-balance"
                    inputMode="numeric"
                    onChange={handleBalanceChange}
                    onKeyDown={handleBalanceKeyDown}
                    placeholder="0"
                    ref={balanceRef}
                    spellCheck={false}
                    type="text"
                    value={formattedBalance}
                  />
                  <span
                    className="onboarding-currency-suffix"
                    aria-hidden="true"
                  >
                    {currencySymbol}
                  </span>
                </div>
                {message ? (
                  <p
                    className="onboarding-field-error"
                    id="onboarding-opening-balance-error"
                    role="alert"
                  >
                    {message}
                  </p>
                ) : (
                  <p
                    className="onboarding-field-hint"
                    id="onboarding-opening-balance-hint"
                  >
                    Nhập số nguyên không âm, tối đa 9.000.000.000.000{" "}
                    {currencySymbol}.
                  </p>
                )}

                <div
                  aria-label="Chọn nhanh số dư"
                  className="onboarding-chips"
                  role="group"
                >
                  {balancePresets.map((preset) => {
                    const active = openingBalance === preset;
                    const label = `${formatBalanceDigits(preset)} ${currencySymbol}`;
                    return (
                      <button
                        aria-pressed={active}
                        className={
                          active
                            ? "onboarding-chip is-active"
                            : "onboarding-chip"
                        }
                        key={preset}
                        onClick={() => pickBalancePreset(preset)}
                        type="button"
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </StepContent>
          )}

          {step === 7 && (
            <StepContent
              copy={`${normalizedName}, bạn sẽ bắt đầu với ví “${normalizedWallet}”.`}
              title="Sẵn sàng bắt đầu"
            >
              <dl className="onboarding-summary">
                <div>
                  <dt>Tên hiển thị</dt>
                  <dd>{normalizedName}</dd>
                </div>
                <div>
                  <dt>Nhịp sống</dt>
                  <dd>{persona}</dd>
                </div>
                <div>
                  <dt>Mục tiêu chính</dt>
                  <dd>{goal}</dd>
                </div>
                <div>
                  <dt>Ví đầu tiên</dt>
                  <dd>
                    {normalizedWallet} · {summaryBalance} {currencySymbol}
                  </dd>
                </div>
              </dl>

              <div className="onboarding-field-group">
                <label
                  className={
                    message
                      ? "consent-row is-invalid"
                      : accepted
                        ? "consent-row is-checked"
                        : "consent-row"
                  }
                  htmlFor="onboarding-consent"
                >
                  <input
                    aria-describedby={
                      message ? "onboarding-consent-error" : undefined
                    }
                    aria-invalid={Boolean(message)}
                    checked={accepted}
                    disabled={busy}
                    id="onboarding-consent"
                    onChange={(event) => {
                      setMessage(null);
                      setAccepted(event.target.checked);
                    }}
                    type="checkbox"
                  />
                  <span>
                    Tôi hiểu dữ liệu tài chính sẽ được lưu và đồng bộ an toàn
                    theo cài đặt của mình.
                  </span>
                </label>
                {message && (
                  <p
                    className="onboarding-field-error"
                    id="onboarding-consent-error"
                    role="alert"
                  >
                    {message}
                  </p>
                )}
              </div>
            </StepContent>
          )}

          <div className="onboarding-actions">
            {step > 0 && (
              <button
                className="onboarding-btn-secondary"
                disabled={busy}
                onClick={goBack}
                type="button"
              >
                <OnboardingIcon name="chevronLeft" />
                <span>Quay lại</span>
              </button>
            )}
            <button
              className="onboarding-btn-primary"
              disabled={busy}
              type="submit"
            >
              <span>
                {busy
                  ? "Đang lưu..."
                  : step === TOTAL_STEPS - 1
                    ? "Bắt đầu cùng PicKet"
                    : "Tiếp tục"}
              </span>
              {!busy && <OnboardingIcon name="chevronRight" />}
            </button>
          </div>
        </form>

        <p className="onboarding-footnote">
          Tài khoản đã xác minh · Dữ liệu sẽ được đồng bộ an toàn.
        </p>
      </main>
    </div>
  );
}

function StepContent({
  children,
  copy,
  title,
}: {
  children?: ReactNode;
  copy: string;
  title: string;
}) {
  return (
    <section className="onboarding-step">
      <h1 className="onboarding-title">{title}</h1>
      <p className="onboarding-copy">{copy}</p>
      {children && <div className="onboarding-body">{children}</div>}
    </section>
  );
}

function OnboardingIcon({ name }: { name: IconName }) {
  switch (name) {
    case "user":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      );
    case "wallet":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5" />
          <path d="M16 13h2" />
        </svg>
      );
    case "banknote":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="6" width="20" height="12" rx="2" />
          <circle cx="12" cy="12" r="2.5" />
          <path d="M6 12h.01M18 12h.01" />
        </svg>
      );
    case "briefcase":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="7" width="20" height="14" rx="2" />
          <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
        </svg>
      );
    case "book":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
        </svg>
      );
    case "sparkles":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
          <path d="M5 19h2M6 18v2M18 4h2M19 3v2" />
        </svg>
      );
    case "home":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m3 10 9-7 9 7" />
          <path d="M5 9v11h14V9" />
          <path d="M9 20v-6h6v6" />
        </svg>
      );
    case "chart":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 3v18h18" />
          <path d="M7 15v-3M12 15V8M17 15v-5" />
        </svg>
      );
    case "coins":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="9" cy="9" r="6" />
          <path d="M18.09 10.37A6 6 0 1 1 10.34 18" />
        </svg>
      );
    case "receipt":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 3v18l2.5-1.5L9 21l3-1.5L15 21l2.5-1.5L20 21V3z" />
          <path d="M8 8h8M8 12h8M8 16h5" />
        </svg>
      );
    case "shield":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case "check":
      return (
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      );
    case "chevronRight":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m9 6 6 6-6 6" />
        </svg>
      );
    case "chevronLeft":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m15 18-6-6 6-6" />
        </svg>
      );
  }
}
