import test from "node:test";
import assert from "node:assert/strict";

import {
  MAX_OPENING_BALANCE,
  caretIndexForDigits,
  formatBalanceDigits,
  sanitizeBalanceDigits,
  validateDisplayName,
  validateOnboardingRequest,
  validateOpeningBalance,
  validateWalletName,
} from "../src/app/onboarding/onboarding-validation.ts";

test("validateDisplayName accepts valid multilingual names and collapses whitespace", () => {
  assert.deepEqual(validateDisplayName("Nguyễn Minh Anh"), {
    ok: true,
    value: "Nguyễn Minh Anh",
  });
  assert.deepEqual(validateDisplayName("  Trần   Thị   Hoa  "), {
    ok: true,
    value: "Trần Thị Hoa",
  });
  assert.deepEqual(validateDisplayName("O'Brien-Smith Jr."), {
    ok: true,
    value: "O'Brien-Smith Jr.",
  });
  assert.deepEqual(validateDisplayName("山田 太郎"), {
    ok: true,
    value: "山田 太郎",
  });
  assert.deepEqual(validateDisplayName("An"), { ok: true, value: "An" });
  assert.deepEqual(validateDisplayName("A".repeat(40)), {
    ok: true,
    value: "A".repeat(40),
  });
});

test("validateDisplayName rejects junk, digits, emoji, symbols and invalid lengths", () => {
  for (const invalid of [
    "",
    "   ",
    "A",
    "A".repeat(41),
    "123456",
    "Minh 123",
    "An 😊",
    "🔥",
    "user@domain",
    "<script>",
    "---",
    ". ' -",
  ]) {
    const result = validateDisplayName(invalid);
    assert.equal(result.ok, false, `expected "${invalid}" to be rejected`);
    assert.ok(result.message.length > 0);
  }
});

test("validateWalletName accepts letters, digits and allowed punctuation", () => {
  assert.deepEqual(validateWalletName("Tiền mặt"), {
    ok: true,
    value: "Tiền mặt",
  });
  assert.deepEqual(validateWalletName("  MB Bank  -  01  "), {
    ok: true,
    value: "MB Bank - 01",
  });
  assert.deepEqual(validateWalletName("Quỹ ăn & chơi_2026"), {
    ok: true,
    value: "Quỹ ăn & chơi_2026",
  });
  assert.deepEqual(validateWalletName("O'Hare.Wallet"), {
    ok: true,
    value: "O'Hare.Wallet",
  });
  assert.deepEqual(validateWalletName("01"), { ok: true, value: "01" });
});

test("validateWalletName rejects empty, too short/long, emoji, symbols and punctuation-only", () => {
  for (const invalid of [
    "",
    "   ",
    "V",
    "V".repeat(41),
    "Ví 💰",
    "Ví @home!",
    "---",
    "___",
    "& . ' -",
  ]) {
    const result = validateWalletName(invalid);
    assert.equal(result.ok, false, `expected "${invalid}" to be rejected`);
    assert.ok(result.message.length > 0);
  }
});

test("validateOpeningBalance accepts non-negative integers up to max", () => {
  assert.deepEqual(validateOpeningBalance("0"), { ok: true, value: 0 });
  assert.deepEqual(validateOpeningBalance("1250000"), {
    ok: true,
    value: 1_250_000,
  });
  assert.deepEqual(validateOpeningBalance(String(MAX_OPENING_BALANCE)), {
    ok: true,
    value: MAX_OPENING_BALANCE,
  });
  assert.deepEqual(validateOpeningBalance(0), { ok: true, value: 0 });
  assert.deepEqual(validateOpeningBalance(MAX_OPENING_BALANCE), {
    ok: true,
    value: MAX_OPENING_BALANCE,
  });
});

test("validateOpeningBalance rejects negative, non-numeric, decimal, empty and over-limit values", () => {
  for (const invalid of [
    "",
    "   ",
    "-1",
    "-500000",
    "abc",
    "100abc",
    "12.5",
    "1.000",
    String(MAX_OPENING_BALANCE + 1),
    "99999999999999999999",
    -1,
    12.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    MAX_OPENING_BALANCE + 1,
  ]) {
    const result = validateOpeningBalance(invalid);
    assert.equal(result.ok, false, `expected ${String(invalid)} to be rejected`);
    assert.ok(result.message.length > 0);
  }
});

test("sanitizeBalanceDigits and formatBalanceDigits strip junk and format Vietnamese thousands", () => {
  assert.equal(sanitizeBalanceDigits(""), "");
  assert.equal(sanitizeBalanceDigits("-"), "");
  assert.equal(sanitizeBalanceDigits("abc-₫"), "");
  assert.equal(sanitizeBalanceDigits("0"), "0");
  assert.equal(sanitizeBalanceDigits("000"), "0");
  assert.equal(sanitizeBalanceDigits("0500"), "500");
  assert.equal(sanitizeBalanceDigits("-1.250a000"), "1250000");

  assert.equal(formatBalanceDigits(""), "");
  assert.equal(formatBalanceDigits("0"), "0");
  assert.equal(formatBalanceDigits("500"), "500");
  assert.equal(formatBalanceDigits("500000"), "500.000");
  assert.equal(formatBalanceDigits("1250000"), "1.250.000");
  assert.equal(formatBalanceDigits("9000000000000"), "9.000.000.000.000");

  assert.equal(caretIndexForDigits("1.250.000", 0), 0);
  assert.equal(caretIndexForDigits("1.250.000", 1), 1);
  assert.equal(caretIndexForDigits("1.250.000", 2), 3);
  assert.equal(caretIndexForDigits("1.250.000", 4), 5);
  assert.equal(caretIndexForDigits("1.250.000", 7), 9);
});

test("validateOnboardingRequest validates and normalizes full onboarding payloads", () => {
  const valid = validateOnboardingRequest({
    displayName: "  Nguyễn   Sơn  ",
    persona: "Đi làm",
    goal: "Tiết kiệm",
    currencyCode: "VND",
    walletName: "  Tiền   mặt  ",
    openingBalance: 1_250_000,
  });
  assert.deepEqual(valid, {
    ok: true,
    value: {
      displayName: "Nguyễn Sơn",
      persona: "Đi làm",
      goal: "Tiết kiệm",
      currencyCode: "VND",
      walletName: "Tiền mặt",
      openingBalance: 1_250_000,
    },
  });

  const badName = validateOnboardingRequest({
    displayName: "12345",
    persona: "Đi làm",
    goal: "Tiết kiệm",
    currencyCode: "VND",
    walletName: "Tiền mặt",
    openingBalance: 0,
  });
  assert.equal(badName.ok, false);
  if (!badName.ok) assert.equal(badName.field, "displayName");

  const badBalance = validateOnboardingRequest({
    displayName: "Minh Anh",
    persona: "Đi làm",
    goal: "Tiết kiệm",
    currencyCode: "VND",
    walletName: "Tiền mặt",
    openingBalance: -500,
  });
  assert.equal(badBalance.ok, false);
  if (!badBalance.ok) assert.equal(badBalance.field, "openingBalance");

  const badCurrency = validateOnboardingRequest({
    displayName: "Minh Anh",
    persona: "Đi làm",
    goal: "Tiết kiệm",
    currencyCode: "EUR",
    walletName: "Tiền mặt",
    openingBalance: 0,
  });
  assert.equal(badCurrency.ok, false);
  if (!badCurrency.ok) assert.equal(badCurrency.field, "currencyCode");
});
