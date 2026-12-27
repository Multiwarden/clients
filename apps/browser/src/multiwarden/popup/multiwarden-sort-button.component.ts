import { ChangeDetectionStrategy, Component } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";

import { IconButtonModule, IconModule, MenuModule } from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

import { ITEM_SORT_OPTIONS, ItemSort } from "../item-sort";
import { multiwardenSetting$, updateMultiwardenSettings } from "../multiwarden-settings";

/** Multiwarden: the button that orders the popup's "All items" by name or by date. */
@Component({
  selector: "app-multiwarden-sort-button",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconButtonModule, IconModule, MenuModule, I18nPipe],
  template: `
    <button
      type="button"
      id="multiwarden-sort-button_button_sort"
      bitIconButton="bwi-up-down-btn"
      data-multiwarden-icon="sort"
      buttonType="primaryGhost"
      [label]="'multiwardenSortItems' | i18n"
      [bitMenuTriggerFor]="sortMenu"
    ></button>
    <bit-menu #sortMenu>
      @for (option of sortOptions; track option.value) {
        <button type="button" bitMenuItem (click)="setSort(option.value)">
          <bit-icon
            slot="start"
            name="bwi-check"
            [class.tw-invisible]="sort() !== option.value"
            aria-hidden="true"
          ></bit-icon>
          {{ option.labelKey | i18n }}
        </button>
      }
    </bit-menu>
  `,
})
export class MultiwardenSortButtonComponent {
  protected readonly sortOptions = ITEM_SORT_OPTIONS;
  protected readonly sort = toSignal(multiwardenSetting$("itemSort"), {
    initialValue: ItemSort.Name as ItemSort,
  });

  protected async setSort(sort: ItemSort) {
    await updateMultiwardenSettings({ itemSort: sort });
  }
}
