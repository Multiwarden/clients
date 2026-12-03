import { TestBed } from "@angular/core/testing";
import { Router, UrlTree } from "@angular/router";
import { mock } from "jest-mock-extended";
import { firstValueFrom, Observable, of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { multiwardenPinnedFlag } from "@bitwarden/common/multiwarden/feature-flag-pins";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { FakeStateProvider, mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
import { StateProvider } from "@bitwarden/state";

import { multiwardenHealth } from "../../../../multiwarden/health-for-everyone";

import {
  canAccessHealthDetail,
  HealthAccessService,
} from "./health-access.service";


describe("Multiwarden: vault health for every account", () => {
  const userId = "00000000-0000-0000-0000-000000000001" as UserId;

  beforeEach(() => {
    const configService = mock<ConfigService>();
    configService.getFeatureFlag$.mockReturnValue(of(false));
    const organizationService = mock<OrganizationService>();
    organizationService.organizations$.mockReturnValue(
      of([{ productTierType: ProductTierType.Enterprise } as Organization]),
    );
    const billing = mock<BillingAccountProfileStateService>();
    billing.hasPremiumFromAnySource$.mockReturnValue(of(false));
    const router = mock<Router>();
    router.createUrlTree.mockReturnValue({} as UrlTree);

    TestBed.configureTestingModule({
      providers: [
        HealthAccessService,
        { provide: ConfigService, useValue: configService },
        { provide: OrganizationService, useValue: organizationService },
        { provide: StateProvider, useValue: new FakeStateProvider(mockAccountServiceWith(userId)) },
        { provide: Router, useValue: router },
        { provide: AccountService, useValue: { activeAccount$: of({ id: userId }) } },
        { provide: BillingAccountProfileStateService, useValue: billing },
      ],
    });
  });

  it("is on", () => {
    expect(multiwardenHealth.forEveryone).toBe(true);
  });

  it("pins the extension's health report flag on, whatever the server sends", () => {
    expect(multiwardenPinnedFlag(FeatureFlag.BrowserExtensionHealthReport)).toBe(true);
  });

  it("shows the Health tab to an account without Premium in a business organization", async () => {
    const service = TestBed.inject(HealthAccessService);

    await expect(firstValueFrom(service.healthEnabled$(userId))).resolves.toBe(true);
  });

  it("opens the risk details without Premium", async () => {
    const result = await TestBed.runInInjectionContext(() =>
      firstValueFrom(
        canAccessHealthDetail(null as never, null as never) as Observable<boolean | UrlTree>,
      ),
    );

    expect(result).toBe(true);
  });
});
