import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";

import { FilterOptionNode, IconButtonModule, IconModule, MenuModule } from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

import { ITEM_SORT_OPTIONS, ItemSort } from "../item-sort";
import { multiwardenSetting$, updateMultiwardenSettings } from "../multiwarden-settings";

type FolderShortcut = { label: string; values: string[] };

/** Every value in `node` and the folders nested under it. */
function valuesOf(node: FilterOptionNode<string>): string[] {
  return [node.value, ...(node.options ?? []).flatMap(valuesOf)];
}

function sameValues(a: readonly string[] | undefined, b: readonly string[]): boolean {
  if (!a || a.length !== b.length) {
    return false;
  }
  const set = new Set(a);
  return b.every((value) => set.has(value));
}

/**
 * Multiwarden: one-click folders and the item order, under the popup's search and filters.
 *
 * Since the 2026.11 redesign a folder sits behind the filter menu, three or four clicks away;
 * this row shows the top-level folders as chips that filter with one click (a parent folder
 * includes its subfolders). The sort button orders "All items" by name or by date.
 */
@Component({
  selector: "app-multiwarden-vault-bar",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconButtonModule, IconModule, MenuModule, I18nPipe],
  host: { class: "tw-block" },
  template: `
    @if (showFolders() || showSort()) {
      <div
        class="tw-flex tw-items-center tw-gap-1 tw-border-0 tw-border-b tw-border-solid tw-border-secondary-300 tw-bg-background tw-px-3 tw-py-1.5 bit-compact:tw-py-1"
        data-testid="multiwarden-vault-bar"
      >
        <div
          class="tw-flex tw-min-w-0 tw-flex-1 tw-gap-1.5 tw-overflow-x-auto [scrollbar-width:none]"
          role="group"
          [attr.aria-label]="'multiwardenFolderShortcuts' | i18n"
        >
          @if (showFolders()) {
            <button
              type="button"
              id="multiwarden-vault-bar_button_all-folders"
              [class]="chipClass(noFolderSelected())"
              [attr.aria-pressed]="noFolderSelected()"
              (click)="foldersChange.emit(undefined)"
            >
              {{ "all" | i18n }}
            </button>
            @for (shortcut of shortcuts(); track shortcut.values[0]) {
              <button
                type="button"
                [class]="chipClass(isSelected(shortcut))"
                [attr.aria-pressed]="isSelected(shortcut)"
                [title]="shortcut.label"
                (click)="toggle(shortcut)"
              >
                <bit-icon name="bwi-folder" class="tw-text-xs" aria-hidden="true"></bit-icon>
                <span class="tw-max-w-32 tw-truncate">{{ shortcut.label }}</span>
              </button>
            }
          }
        </div>
        @if (showSort()) {
          <button
            type="button"
            id="multiwarden-vault-bar_button_sort"
            bitIconButton="bwi-up-down-btn"
            size="small"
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
        }
      </div>
    }
  `,
})
export class MultiwardenVaultBarComponent {
  /** The popup's folder filter options, nested ("No folder" first, as in the filter menu). */
  readonly folders = input<readonly FilterOptionNode<string>[]>([]);
  /** The folder filter's current value. */
  readonly selected = input<readonly string[] | undefined>(undefined);
  /** Whether the sort button is offered (only where "All items" is listed). */
  readonly sortable = input(true);
  /** Emits the folder filter's new value; `undefined` clears it. */
  readonly foldersChange = output<string[] | undefined>();

  protected readonly sortOptions = ITEM_SORT_OPTIONS;
  protected readonly sort = toSignal(multiwardenSetting$("itemSort"), {
    initialValue: ItemSort.Name as ItemSort,
  });
  private readonly enabled = toSignal(multiwardenSetting$("folderShortcuts"), {
    initialValue: true,
  });

  protected readonly shortcuts = computed<FolderShortcut[]>(() =>
    this.folders().map((node) => ({ label: node.label, values: valuesOf(node) })),
  );

  protected readonly showFolders = computed(() => this.enabled() && this.shortcuts().length > 0);
  protected readonly showSort = computed(() => this.enabled() && this.sortable());

  protected readonly noFolderSelected = computed(() => !this.selected()?.length);

  protected isSelected(shortcut: FolderShortcut): boolean {
    return sameValues(this.selected(), shortcut.values);
  }

  protected toggle(shortcut: FolderShortcut) {
    this.foldersChange.emit(this.isSelected(shortcut) ? undefined : [...shortcut.values]);
  }

  protected async setSort(sort: ItemSort) {
    await updateMultiwardenSettings({ itemSort: sort });
  }

  protected chipClass(active: boolean): string {
    const base =
      "tw-inline-flex tw-shrink-0 tw-items-center tw-gap-1 tw-rounded-full tw-border tw-border-solid tw-px-2.5 tw-py-0.5 tw-text-xs tw-font-medium tw-cursor-pointer focus-visible:tw-outline-none focus-visible:tw-ring-2 focus-visible:tw-ring-primary-600";
    return active
      ? `${base} tw-border-primary-600 tw-bg-primary-600 tw-text-contrast`
      : `${base} tw-border-secondary-300 tw-bg-transparent tw-text-main hover:tw-bg-secondary-100`;
  }
}
