import { mock } from "jest-mock-extended";

import {
  MultiAccountScope,
  registerMultiAccountScope,
} from "@bitwarden/common/multiwarden/multi-account-scope";
import { UserId } from "@bitwarden/common/types/guid";

import {
  DEFAULT_MULTIWARDEN_SETTINGS,
  getMultiwardenSettings,
} from "../../multiwarden/multiwarden-settings";

import { getLastAccountForSite } from "./last-account";
import { accountFirst, preferredAccountFor } from "./preferred-account";

jest.mock("./last-account");
jest.mock("../../multiwarden/multiwarden-settings", () => ({
  ...jest.requireActual("../../multiwarden/multiwarden-settings"),
  getMultiwardenSettings: jest.fn(),
}));

const work = "work" as UserId;
const home = "home" as UserId;
const url = "https://login.example.com/start";

describe("preferred account", () => {
  const scope = mock<MultiAccountScope>();

  beforeEach(() => {
    scope.hasMultipleUnlocked.mockResolvedValue(true);
    scope.ownerOf.mockImplementation((id) => (id?.startsWith("work") ? work : home));
    registerMultiAccountScope(scope);
    jest.mocked(getMultiwardenSettings).mockResolvedValue(DEFAULT_MULTIWARDEN_SETTINGS);
    jest
      .mocked(getLastAccountForSite)
      .mockImplementation(async (site) => (site === "example.com" ? work : undefined));
  });

  afterEach(() => registerMultiAccountScope(undefined));

  it("is the account last used on the site", async () => {
    expect(await preferredAccountFor(url)).toBe(work);
    expect(await preferredAccountFor("https://other.example.org")).toBeUndefined();
  });

  it("is off with the setting off, or with one account unlocked", async () => {
    jest.mocked(getMultiwardenSettings).mockResolvedValue({
      ...DEFAULT_MULTIWARDEN_SETTINGS,
      preferLastUsedAccount: false,
    });
    expect(await preferredAccountFor(url)).toBeUndefined();

    jest.mocked(getMultiwardenSettings).mockResolvedValue(DEFAULT_MULTIWARDEN_SETTINGS);
    scope.hasMultipleUnlocked.mockResolvedValue(false);
    expect(await preferredAccountFor(url)).toBeUndefined();
  });

  it("puts that account's items first and keeps the order within each account", () => {
    const items = ["home-1", "work-2", "home-2", "work-1"].map((id) => ({ id }));
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);

    expect([...items].sort(accountFirst(work, byId)).map(({ id }) => id)).toEqual([
      "work-1",
      "work-2",
      "home-1",
      "home-2",
    ]);
    expect([...items].sort(accountFirst(undefined, byId)).map(({ id }) => id)).toEqual([
      "home-1",
      "home-2",
      "work-1",
      "work-2",
    ]);
  });
});
