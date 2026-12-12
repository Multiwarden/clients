import { BehaviorSubject, of } from "rxjs";

import { UserId } from "@bitwarden/common/types/guid";

import { multiwardenCanCopyTotp } from "./multiwarden-totp";

const ACTIVE = "active-user" as UserId;
const OWNER = "owner-user" as UserId;

function setup(premium: Record<string, boolean>) {
  const active$ = new BehaviorSubject<{ id: UserId } | null>({ id: ACTIVE });
  const combined = {
    // Combined mode: preparing for the item makes its owner the active account.
    prepareFor: jest.fn(async () => active$.next({ id: OWNER })),
  };
  const accountService = { activeAccount$: active$ } as any;
  const billing = {
    hasPremiumFromAnySource$: jest.fn((id: UserId) => of(premium[id] ?? false)),
  } as any;
  return { combined, accountService, billing };
}

describe("multiwardenCanCopyTotp", () => {
  it("uses the owning account's Premium, not the account that was active", async () => {
    const { combined, accountService, billing } = setup({ [ACTIVE]: false, [OWNER]: true });

    const allowed = await multiwardenCanCopyTotp(
      { id: "c1", login: { hasTotp: true } },
      combined,
      accountService,
      billing,
    );

    expect(combined.prepareFor).toHaveBeenCalledWith("c1");
    expect(billing.hasPremiumFromAnySource$).toHaveBeenCalledWith(OWNER);
    expect(allowed).toBe(true);
  });

  it("refuses when the owning account has no Premium, even if the active one has", async () => {
    const { combined, accountService, billing } = setup({ [ACTIVE]: true, [OWNER]: false });

    const allowed = await multiwardenCanCopyTotp(
      { id: "c1", login: { hasTotp: true } },
      combined,
      accountService,
      billing,
    );

    expect(allowed).toBe(false);
  });

  it("allows organization items that use TOTP without Premium", async () => {
    const { combined, accountService, billing } = setup({});

    const allowed = await multiwardenCanCopyTotp(
      { id: "c1", organizationUseTotp: true, login: { hasTotp: true } },
      combined,
      accountService,
      billing,
    );

    expect(allowed).toBe(true);
    expect(combined.prepareFor).toHaveBeenCalledWith("c1");
  });

  it("refuses items without a TOTP key", async () => {
    const { combined, accountService, billing } = setup({ [OWNER]: true });

    expect(
      await multiwardenCanCopyTotp({ id: "c1", login: {} }, combined, accountService, billing),
    ).toBe(false);
    expect(combined.prepareFor).not.toHaveBeenCalled();
  });
});
