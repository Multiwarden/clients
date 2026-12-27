import { ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { Router } from "@angular/router";
import { mock } from "jest-mock-extended";
import { BehaviorSubject, of } from "rxjs";

import { MultiwardenCombinedService } from "@bitwarden/angular/multiwarden";
import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { DomainSettingsService } from "@bitwarden/common/autofill/services/domain-settings.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CipherId, UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { CipherAuthorizationService } from "@bitwarden/common/vault/services/cipher-authorization.service";
import { DialogService, ToastService } from "@bitwarden/components";
import { PasswordRepromptService } from "@bitwarden/vault";

import { PopupCipherViewLike } from "../../views/popup-cipher.view";

import { TrashListItemsContainerComponent } from "./trash-list-items-container.component";

describe("TrashListItemsContainerComponent", () => {
  let fixture: ComponentFixture<TrashListItemsContainerComponent>;
  const cipherAuthorizationService = mock<CipherAuthorizationService>();
  const cipherService = mock<CipherService>();
  const passwordRepromptService = mock<PasswordRepromptService>();

  // Multiwarden: the trashed item is of another account than the active one.
  const activeAccount$ = new BehaviorSubject({ id: "active" } as Account);
  const multiwardenCombined = {
    accountFor$: jest.fn(() => of(undefined)),
    prepareFor: jest.fn(async (_cipherId: string) =>
      activeAccount$.next({ id: "owner" } as Account),
    ),
  };

  const trashedCipher = Object.assign(new CipherView(), {
    id: "trashed" as CipherId,
    name: "Trashed item",
    deletedDate: new Date(),
  }) as PopupCipherViewLike;

  beforeEach(async () => {
    jest.clearAllMocks();
    activeAccount$.next({ id: "active" } as Account);
    passwordRepromptService.passwordRepromptCheck.mockResolvedValue(true);
    cipherAuthorizationService.canDeleteCipher$.mockReturnValue(of(true));

    await TestBed.configureTestingModule({
      imports: [TrashListItemsContainerComponent],
      providers: [
        { provide: CipherAuthorizationService, useValue: cipherAuthorizationService },
        { provide: AccountService, useValue: { activeAccount$ } },
        { provide: CipherService, useValue: cipherService },
        { provide: MultiwardenCombinedService, useValue: multiwardenCombined },
        { provide: LogService, useValue: mock<LogService>() },
        { provide: ToastService, useValue: mock<ToastService>() },
        { provide: I18nService, useValue: { t: (key: string) => key } },
        { provide: DialogService, useValue: mock<DialogService>() },
        { provide: PasswordRepromptService, useValue: passwordRepromptService },
        { provide: Router, useValue: { url: "/trash", navigate: jest.fn() } },
        {
          provide: EnvironmentService,
          useValue: { environment$: of({ getIconsUrl: (): string => null }) },
        },
        { provide: DomainSettingsService, useValue: { showFavicons$: of(false) } },
        { provide: ConfigService, useValue: { getFeatureFlag$: () => of(false) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TrashListItemsContainerComponent);
    fixture.componentInstance.ciphers = [trashedCipher];
  });

  const moreOptionsButton = () => fixture.debugElement.query(By.css("button[bitIconButton]"));

  it("shows the row menu when the cipher can be restored", () => {
    cipherAuthorizationService.canRestoreCipher$.mockReturnValue(of(true));

    fixture.detectChanges();

    expect(cipherAuthorizationService.canRestoreCipher$).toHaveBeenCalledWith(trashedCipher);
    expect(moreOptionsButton()).not.toBeNull();
  });

  it("hides the row menu when the cipher cannot be restored", () => {
    cipherAuthorizationService.canRestoreCipher$.mockReturnValue(of(false));

    fixture.detectChanges();

    expect(moreOptionsButton()).toBeNull();
  });

  describe("Multiwarden: an item of another account", () => {
    const owner = "owner" as UserId;

    /** The account that is active when the password is asked for. */
    let repromptAccount: string | undefined;

    beforeEach(() => {
      repromptAccount = undefined;
      passwordRepromptService.passwordRepromptCheck.mockImplementation(async () => {
        repromptAccount = activeAccount$.value.id;
        return true;
      });
    });

    it("is restored in its own account", async () => {
      await fixture.componentInstance.restore(trashedCipher);

      expect(cipherService.restoreWithServer).toHaveBeenCalledWith("trashed", owner);
    });

    it("is deleted from its own account, after that account's password", async () => {
      // The component's own imports bring a DialogService that comes before the one above.
      const dialogService = fixture.debugElement.injector.get(DialogService);
      jest.spyOn(dialogService, "openSimpleDialog").mockResolvedValue(true);

      await fixture.componentInstance.delete(trashedCipher);

      expect(repromptAccount).toBe(owner);
      expect(cipherService.deleteWithServer).toHaveBeenCalledWith("trashed", owner);
    });

    it("is opened after its own account's password", async () => {
      await fixture.componentInstance.onViewCipher(trashedCipher);

      expect(repromptAccount).toBe(owner);
    });

    it("shows whose it is", () => {
      cipherAuthorizationService.canRestoreCipher$.mockReturnValue(of(true));

      fixture.detectChanges();

      const badge = fixture.nativeElement.querySelector("[data-multiwarden-cipher]");
      expect(badge?.getAttribute("data-multiwarden-cipher")).toBe("trashed");
    });
  });
});
