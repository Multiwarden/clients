import { MockProxy, mock } from "jest-mock-extended";
import { of } from "rxjs";

import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { UserId } from "@bitwarden/common/types/guid";
import { DialogService } from "@bitwarden/components";

import { PasswordRepromptService } from "./password-reprompt.service";

describe("PasswordRepromptService", () => {
  let passwordRepromptService: PasswordRepromptService;

  let userVerificationService: MockProxy<UserVerificationService>;
  let dialogService: MockProxy<DialogService>;

  beforeEach(() => {
    dialogService = mock<DialogService>();
    userVerificationService = mock<UserVerificationService>();

    passwordRepromptService = new PasswordRepromptService(dialogService, userVerificationService);
  });

  describe("enabled()", () => {
    it("returns false if a user does not have a master password", async () => {
      userVerificationService.hasMasterPassword.mockResolvedValue(false);

      expect(await passwordRepromptService.enabled()).toBe(false);
    });
    it("returns true if the user has a master password", async () => {
      userVerificationService.hasMasterPassword.mockResolvedValue(true);

      expect(await passwordRepromptService.enabled()).toBe(true);
    });
  });

  describe("Multiwarden: showPasswordPrompt() for another account", () => {
    const owner = "owner" as UserId;

    beforeEach(() => {
      // The active account has no master password.
      userVerificationService.hasMasterPassword.mockImplementation(
        async (userId) => userId === owner,
      );
      dialogService.open.mockReturnValue({ closed: of(false) } as never);
    });

    it("asks for the master password of the account that owns the item", async () => {
      expect(await passwordRepromptService.showPasswordPrompt(owner)).toBe(false);
      expect(dialogService.open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ data: { multiwardenUserId: owner } }),
      );
    });

    it("goes by the active account without an owner", async () => {
      expect(await passwordRepromptService.showPasswordPrompt()).toBe(true);
      expect(dialogService.open).not.toHaveBeenCalled();
    });
  });
});
