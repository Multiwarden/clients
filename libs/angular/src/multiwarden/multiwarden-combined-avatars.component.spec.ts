import { TestBed } from "@angular/core/testing";

import { UserId } from "@bitwarden/common/types/guid";

import { MultiwardenCombinedAvatarsComponent } from "./multiwarden-combined-avatars.component";
import { MultiwardenAccount } from "./multiwarden-combined.service";

function accounts(...unlocked: boolean[]): MultiwardenAccount[] {
  return unlocked.map((isUnlocked, i): MultiwardenAccount => ({
    userId: `user-${i}` as UserId,
    email: `${i}@example.com`,
    name: `A${i}`,
    label: `${i}@example.com`,
    autofill: true,
    avatarColor: null,
    unlocked: isUnlocked,
    active: i === 0,
  }));
}

function circles(list: MultiwardenAccount[], max = 3): (string | undefined)[] {
  const fixture = TestBed.createComponent(MultiwardenCombinedAvatarsComponent);
  fixture.componentRef.setInput("accounts", list);
  fixture.componentRef.setInput("max", max);
  fixture.detectChanges();
  const avatars: NodeListOf<Element> = fixture.nativeElement.querySelectorAll("bit-avatar text");
  return Array.from(avatars).map((avatar) => avatar.textContent?.trim());
}

describe("MultiwardenCombinedAvatarsComponent", () => {
  it.each([
    ["two accounts", accounts(true, true), ["A0", "A1"]],
    ["three accounts", accounts(true, true, true), ["A0", "A1", "A2"]],
    ["five accounts", accounts(true, true, true, true, true), ["A0", "A1", "+3"]],
    ["a locked account", accounts(true, false, true), ["A0", "A2"]],
  ])("draws %s", (_, list, expected) => {
    expect(circles(list)).toEqual(expected);
  });

  it("draws fewer circles where there is less room", () => {
    expect(circles(accounts(true, true), 2)).toEqual(["A0", "A1"]);
    expect(circles(accounts(true, true, true), 2)).toEqual(["A0", "+2"]);
  });
});
