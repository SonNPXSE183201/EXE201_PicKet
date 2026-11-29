import assert from "node:assert/strict";
import test from "node:test";

import { vietnamPhoneToE164 } from "./phone-input";

test("Vietnamese numbers are accepted as 10 digits with 0 or 9 digits after +84", () => {
  for (const input of ["0937634740", "937634740", "84937634740", "+84937634740", "0937 634 740"]) {
    assert.equal(vietnamPhoneToE164(input), "+84937634740", input);
  }
  for (const input of ["", "12345", "09376347", "093763474012"]) {
    assert.equal(vietnamPhoneToE164(input), null, input);
  }
});
