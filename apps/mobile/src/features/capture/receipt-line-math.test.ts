import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { lineMismatch, parseLineNumber } from "./receipt-line-math";

describe("parseLineNumber", () => {
  it("reads money with Vietnamese grouping", () => {
    assert.equal(parseLineNumber("16000", false), 16000);
    assert.equal(parseLineNumber("1.500.000", false), 1500000);
    assert.equal(parseLineNumber("12,5", false), null);
    assert.equal(parseLineNumber("", false), null);
  });
  it("reads weighed quantities", () => {
    assert.equal(parseLineNumber("0,224", true), 0.224);
    assert.equal(parseLineNumber("2", true), 2);
    assert.equal(parseLineNumber("0", true), null);
    assert.equal(parseLineNumber("1,2345", true), null);
  });
});

describe("lineMismatch", () => {
  it("flags qty x unit that differs from the total", () => {
    assert.equal(lineMismatch({ quantity: 2, unitPrice: 8000, total: 16000 }), false);
    assert.equal(lineMismatch({ quantity: 0.224, unitPrice: 127000, total: 28448 }), false);
    assert.equal(lineMismatch({ quantity: 1, unitPrice: 70000, total: 60000 }), true);
    assert.equal(lineMismatch({ quantity: 1, unitPrice: 0, total: 0 }), false);
  });
});
