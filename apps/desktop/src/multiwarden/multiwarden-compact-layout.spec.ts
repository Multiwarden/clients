import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { BehaviorSubject, NEVER } from "rxjs";

import { CompactModeService } from "@bitwarden/components";

import { applyMultiwardenCompactLayout, vaultListRowHeight } from "./multiwarden-compact-layout";

@Component({ template: "", changeDetection: ChangeDetectionStrategy.OnPush })
class RowHeightComponent {
  readonly rowHeight = vaultListRowHeight(76.5);
}

describe("Multiwarden compact layout", () => {
  const rowHeightWith = (enabled$?: BehaviorSubject<boolean>) => {
    TestBed.configureTestingModule({
      providers: enabled$ ? [{ provide: CompactModeService, useValue: { enabled$ } }] : [],
    });
    return TestBed.createComponent(RowHeightComponent).componentInstance.rowHeight;
  };

  it("shortens the vault list's rows only while the compact layout is on", () => {
    const enabled$ = new BehaviorSubject(false);
    const rowHeight = rowHeightWith(enabled$);
    expect(rowHeight()).toBe(76.5);

    enabled$.next(true);
    expect(rowHeight()).toBe(52);
  });

  it("keeps Bitwarden's row height without a compact mode service", () => {
    expect(rowHeightWith()()).toBe(76.5);
  });

  it("gives the rows the height that the scrolling counts with, border included", () => {
    applyMultiwardenCompactLayout(new BehaviorSubject(true), NEVER);

    expect(document.head.textContent).toMatch(/app-vault-list td\[bitCell\] \{\s*height: 51px;/);
  });
});
