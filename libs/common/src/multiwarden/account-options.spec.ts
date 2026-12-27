import { UserId } from "../types/guid";

import { MAX_ACCOUNT_NAME_LENGTH, withAccountOptions } from "./account-options";

const work = "work" as UserId;
const home = "home" as UserId;

describe("withAccountOptions", () => {
  it("changes one account and keeps the others", () => {
    expect(withAccountOptions({ [home]: { name: "Home" } }, work, { name: " Work " })).toEqual({
      [home]: { name: "Home" },
      [work]: { name: "Work" },
    });
  });

  it("keeps the options that are not changed", () => {
    const current = { [work]: { name: "Work" } };
    expect(withAccountOptions(current, work, { autofill: false })).toEqual({
      [work]: { name: "Work", autofill: false },
    });
  });

  it("stores nothing for an account that is back at the defaults", () => {
    const current = { [work]: { name: "Work", autofill: false } };
    expect(withAccountOptions(current, work, { name: "", autofill: true })).toEqual({});
  });

  it("limits the length of a name", () => {
    const { [work]: options } = withAccountOptions({}, work, { name: "x".repeat(100) });
    expect(options?.name).toHaveLength(MAX_ACCOUNT_NAME_LENGTH);
  });
});
