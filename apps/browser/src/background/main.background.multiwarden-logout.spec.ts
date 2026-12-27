import { BehaviorSubject, of } from "rxjs";

import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { LogoutReason } from "@bitwarden/common/auth/logout";
import { UserId } from "@bitwarden/common/types/guid";

import { forgetAccount } from "../autofill/multiwarden/last-account";

import MainBackground from "./main.background";

jest.mock("../autofill/multiwarden/last-account");

const alice = "alice" as UserId;
const bob = "bob" as UserId;

// Only what logout() uses; the whole background can't be built in a test.
describe("MainBackground.logout", () => {
  let background: any;

  const logout = (reason: LogoutReason, userId?: UserId) =>
    MainBackground.prototype.logout.call(background, reason, userId);

  beforeEach(() => {
    jest.mocked(forgetAccount).mockReset();
    const service = () => new Proxy({} as any, { get: (t, key) => (t[key] ??= jest.fn()) });
    background = new Proxy({} as any, { get: (t, key) => (t[key] ??= service()) });
    background.accountService = {
      activeAccount$: new BehaviorSubject({ id: alice }),
      nextUpAccount$: of({ id: bob }),
      clean: jest.fn(),
    };
    background.authService = { authStatusFor$: () => of(AuthenticationStatus.LoggedOut) };
    background.needsStorageReseed = jest.fn().mockResolvedValue(false);
    background.switchAccount = jest.fn();
    background.refreshMenu = jest.fn();
    background.updateOverlayCiphers = jest.fn();
  });

  it.each(["vaultTimeout", "sessionExpired", "invalidSecurityStamp"] as LogoutReason[])(
    "keeps the active account when another one is logged out (%s)",
    async (reason) => {
      await logout(reason, bob);

      expect(background.switchAccount).not.toHaveBeenCalled();
      expect(background.accountService.clean).toHaveBeenCalledWith(bob);
      expect(background.updateOverlayCiphers).toHaveBeenCalled();
      expect(background.mainContextMenuHandler.noAccess).not.toHaveBeenCalled();
      expect(forgetAccount).not.toHaveBeenCalled();
    },
  );

  it("keeps the active account when the user logs out of another one", async () => {
    await logout("userInitiated", bob);

    expect(background.switchAccount).toHaveBeenCalledWith(alice);
    expect(forgetAccount).toHaveBeenCalledWith(bob);
  });

  it("goes to the next account when the active one is logged out", async () => {
    await logout("vaultTimeout", alice);

    expect(background.switchAccount).toHaveBeenCalledWith(bob);
    expect(background.mainContextMenuHandler.noAccess).toHaveBeenCalled();
  });
});
