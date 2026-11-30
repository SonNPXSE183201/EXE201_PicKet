import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

import { hasAccentedInput, validateEmail, vietnameseImeMessage } from "./auth-errors";

const read = (path: string) => readFileSync(resolve("src", path), "utf8");

test("an email changed by Telex (anhson → ánhon) is stopped with a clear reason", () => {
  assert.equal(validateEmail("ánhon20027774@gmail.com"), vietnameseImeMessage);
  assert.equal(validateEmail("anhson20027774@gmail.com"), null);
  assert.equal(hasAccentedInput("ánhon@gmail.com"), true);
  assert.equal(hasAccentedInput(" 0912345678 "), false);
  assert.equal(hasAccentedInput("anhson@gmail.com"), false);
});

test("sign-in refuses an accented email or phone before calling Supabase", () => {
  const login = read("app/(auth)/login.tsx");
  assert.match(login, /if \(hasAccentedInput\(identifier\)\)[\s\S]*?setMessage\(vietnameseImeMessage\)[\s\S]*?void run\("password"/);
});

test("a shown password keeps a password keyboard, so Telex cannot change it", () => {
  const login = read("app/(auth)/login.tsx");
  assert.match(login, /keyboardType=\{visible \? "visible-password" : "default"\}/);
  const create = read("features/auth/create-password-screen.tsx");
  assert.match(create, /keyboardType=\{visible \? "visible-password" : "default"\}/);
  assert.match(create, /keyboardType=\{confirmVisible \? "visible-password" : "default"\}/);
});
