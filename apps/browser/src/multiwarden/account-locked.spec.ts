import { Subject } from "rxjs";

import { UserId } from "@bitwarden/common/types/guid";

import { anotherAccountLocked$ } from "./account-locked";

describe("anotherAccountLocked$", () => {
  const unlocked$ = new Subject<{ userId: UserId }[]>();
  const accounts = (...ids: string[]) => ids.map((id) => ({ userId: id as UserId }));

  it("emits only when an account locks while another stays unlocked", () => {
    const locked = jest.fn();
    anotherAccountLocked$(unlocked$).subscribe(locked);

    unlocked$.next(accounts("alice", "bob"));
    // Another account became active: only the order changes.
    unlocked$.next(accounts("bob", "alice"));
    expect(locked).not.toHaveBeenCalled();

    unlocked$.next(accounts("alice"));
    expect(locked).toHaveBeenCalledTimes(1);

    // Everything is locked: Bitwarden's own handling applies.
    unlocked$.next(accounts());
    unlocked$.next(accounts("alice"));
    unlocked$.next(accounts("alice", "bob"));
    expect(locked).toHaveBeenCalledTimes(1);
  });
});
