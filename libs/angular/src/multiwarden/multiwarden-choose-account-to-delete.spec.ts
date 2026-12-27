import { BehaviorSubject, of } from "rxjs";

import { UserId } from "@bitwarden/common/types/guid";
import { DialogService } from "@bitwarden/components";

import { MultiwardenAccount, MultiwardenCombinedService } from "./multiwarden-combined.service";
import { multiwardenChooseAccountToDelete } from "./multiwarden-guards";

const alice = "alice" as UserId;
const bob = "bob" as UserId;

describe("multiwardenChooseAccountToDelete", () => {
  let enabled: boolean;
  let chosen: UserId | undefined;
  let accounts$: BehaviorSubject<MultiwardenAccount[]>;
  let active: UserId;
  let open: jest.Mock;
  let activate: jest.Mock;

  const accounts = (active: UserId) =>
    [alice, bob].map((userId) => ({ userId, unlocked: true, active: userId === active }) as never);

  const choose = () =>
    multiwardenChooseAccountToDelete(
      {
        enabled$: of(enabled),
        accounts$,
        isActive: async (userId: UserId) => userId === active,
        activate,
      } as unknown as MultiwardenCombinedService,
      { open } as unknown as DialogService,
    );

  beforeEach(() => {
    enabled = true;
    chosen = bob;
    active = alice;
    accounts$ = new BehaviorSubject<MultiwardenAccount[]>(accounts(alice));
    open = jest.fn(() => ({ closed: of(chosen) }));
    // The account list follows later, as in the app.
    activate = jest.fn(async (userId: UserId) => void (active = userId));
  });

  it("asks which account and makes it active", async () => {
    expect(await choose()).toBe(true);
    expect(open.mock.calls[0][1].data.purpose).toBe("delete");
    expect(activate).toHaveBeenCalledWith(bob);
  });

  it("stops when the user cancels", async () => {
    chosen = undefined;
    expect(await choose()).toBe(false);
    expect(activate).not.toHaveBeenCalled();
  });

  it("stops when the chosen account didn't become active", async () => {
    activate.mockResolvedValue(undefined);
    expect(await choose()).toBe(false);
  });

  it("doesn't ask outside combined mode", async () => {
    enabled = false;
    expect(await choose()).toBe(true);
    expect(open).not.toHaveBeenCalled();
  });
});
