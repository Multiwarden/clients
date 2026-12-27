import { of } from "rxjs";

import { EnvironmentService } from "../platform/abstractions/environment.service";
import { UserId } from "../types/guid";

import { iconsUrlFor } from "./icons-url";
import { MultiAccountScope, registerMultiAccountScope } from "./multi-account-scope";

const work = "work" as UserId;

describe("iconsUrlFor", () => {
  const environmentService = {
    environment$: of({ getIconsUrl: () => "https://icons.active.example" }),
    getEnvironment$: (userId: UserId) =>
      of({ getIconsUrl: () => `https://icons.${userId}.example` }),
  } as unknown as EnvironmentService;

  beforeEach(() =>
    registerMultiAccountScope({
      ownerOf: (id: string) => (id === "work-item" ? work : undefined),
    } as unknown as MultiAccountScope),
  );
  afterEach(() => registerMultiAccountScope(undefined));

  it("uses the server of the account that owns the item", async () => {
    expect(await iconsUrlFor(environmentService, "work-item")).toBe("https://icons.work.example");
  });

  it("uses the active account's server for an item without a known account", async () => {
    expect(await iconsUrlFor(environmentService, "other")).toBe("https://icons.active.example");
    expect(await iconsUrlFor(environmentService, undefined)).toBe("https://icons.active.example");
  });
});
