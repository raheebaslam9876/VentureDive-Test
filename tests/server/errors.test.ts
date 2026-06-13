import { AppError, asAppError } from "../../src/server/domain/errors.js";
import { stableUuid } from "../../src/server/domain/ids.js";

describe("domain utilities", () => {
  it("preserves application errors and safely wraps unknown errors", () => {
    const expected = new AppError("BAD", "Bad input", 400);
    expect(asAppError(expected)).toBe(expected);
    expect(asAppError(new Error("secret"))).toMatchObject({
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred.",
      statusCode: 500
    });
  });

  it("creates stable UUID-shaped identifiers", () => {
    expect(stableUuid("same")).toBe(stableUuid("same"));
    expect(stableUuid("same")).not.toBe(stableUuid("different"));
    expect(stableUuid("same")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/
    );
  });
});
