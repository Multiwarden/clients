import { mock } from "jest-mock-extended";
import { firstValueFrom, of } from "rxjs";

import { OrganizationService } from "../admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "../admin-console/abstractions/policy/policy.service.abstraction";
import { Policy } from "../admin-console/models/domain/policy";
import { AccountService } from "../auth/abstractions/account.service";
import { UserId } from "../types/guid";
import { CipherType } from "../vault/enums/cipher-type";
import { RestrictedItemTypesService } from "../vault/services/restricted-item-types.service";
import { CipherLike } from "../vault/types/cipher-like";

import { withoutRestrictedItems } from "./restricted-items";

const active = "active" as UserId;
const other = "other" as UserId;

const items = [{ type: CipherType.Card }, { type: CipherType.Login }] as CipherLike[];

describe("withoutRestrictedItems", () => {
  let policyOf: UserId;
  let service: RestrictedItemTypesService;

  beforeEach(() => {
    const accountService = mock<AccountService>();
    accountService.activeAccount$ = of({ id: active }) as never;
    const organizationService = mock<OrganizationService>();
    organizationService.organizations$.mockReturnValue(of([]));
    const policyService = mock<PolicyService>();
    policyService.policiesByType$.mockImplementation((_type, userId) =>
      of(userId === policyOf ? [{ organizationId: "o", data: null } as unknown as Policy] : []),
    );
    service = new RestrictedItemTypesService(accountService, organizationService, policyService);
  });

  const typesFor = async (userId: UserId) =>
    (await firstValueFrom(of(items).pipe(withoutRestrictedItems(service, userId)))).map(
      (item) => item.type,
    );

  it("hides cards of an account whose organization forbids them, also when it isn't active", async () => {
    policyOf = other;

    expect(await typesFor(other)).toEqual([CipherType.Login]);
    expect(await typesFor(active)).toEqual([CipherType.Card, CipherType.Login]);
  });

  it("keeps the cards of other accounts when the active account's organization forbids them", async () => {
    policyOf = active;

    expect(await typesFor(other)).toEqual([CipherType.Card, CipherType.Login]);
    expect(await typesFor(active)).toEqual([CipherType.Login]);
  });
});
