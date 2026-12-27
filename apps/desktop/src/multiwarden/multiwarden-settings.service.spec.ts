import { TestBed } from "@angular/core/testing";
import { firstValueFrom } from "rxjs";

import { StateProvider } from "@bitwarden/common/platform/state";
import { FakeStateProvider, mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";

import { MultiwardenSettingsService } from "./multiwarden-settings.service";

describe("MultiwardenSettingsService", () => {
  const first = "11111111-1111-1111-1111-111111111111" as UserId;
  const second = "22222222-2222-2222-2222-222222222222" as UserId;
  let service: MultiwardenSettingsService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: StateProvider,
          useValue: new FakeStateProvider(mockAccountServiceWith(first)),
        },
      ],
    });
    service = TestBed.inject(MultiwardenSettingsService);
  });

  it("starts without account names", async () => {
    expect(await firstValueFrom(service.setting$("accounts"))).toEqual({});
  });

  it("keeps names per account, next to the other settings", async () => {
    await service.update({ compactLayout: true });
    await service.updateAccountOptions(first, { name: " Home " });
    await service.updateAccountOptions(second, { name: "Work" });
    await service.updateAccountOptions(first, { name: "" });

    expect(await firstValueFrom(service.settings$)).toMatchObject({
      compactLayout: true,
      accounts: { [second]: { name: "Work" } },
    });
    expect(await firstValueFrom(service.setting$("accounts"))).not.toHaveProperty(first);
  });
});
