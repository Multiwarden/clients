import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { Router } from "@angular/router";
import { combineLatest, map, of, switchMap } from "rxjs";

import { MultiwardenCombinedService } from "@bitwarden/angular/multiwarden";
import { IconComponent as AppVaultIconComponent } from "@bitwarden/angular/vault/components/icon.component";
import {
  applyMergeUris,
  DuplicateGroup,
  findDuplicateGroups,
  findExpiring,
  findOldPasswords,
  MergePlan,
  OwnedCipher,
  passwordChangedAt,
  planMerge,
} from "@bitwarden/common/multiwarden/vault-tidy";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import {
  BadgeModule,
  ButtonModule,
  DialogModule,
  DialogService,
  ItemModule,
  SectionComponent,
  SectionHeaderComponent,
  ToastService,
  TypographyModule,
} from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

/** Passwords older than this many months are listed as old. */
const OLD_PASSWORD_MONTHS = 12;
/** Items whose "Expires" date falls within this many days are listed. */
const EXPIRING_DAYS = 30;
/** How many entries a section shows before "Show all". */
const PREVIEW = 5;
/** What `merging` holds while every group is being merged. */
const MERGE_ALL = "*";

/**
 * Multiwarden: Settings → Multiwarden → Tidy up vault, the desktop counterpart of the extension's
 * page (`apps/browser/src/multiwarden/popup/multiwarden-tidy.component.ts`). Same rules, from
 * `libs/common/src/multiwarden/vault-tidy.ts`: duplicates across every unlocked account (with a
 * merge for copies in the same account), passwords that haven't changed in a year, and items whose
 * "Expires" field says they are due.
 */
@Component({
  selector: "app-multiwarden-tidy-dialog",
  templateUrl: "multiwarden-tidy-dialog.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppVaultIconComponent,
    BadgeModule,
    ButtonModule,
    DialogModule,
    ItemModule,
    SectionComponent,
    SectionHeaderComponent,
    TypographyModule,
    I18nPipe,
  ],
})
export class MultiwardenTidyDialogComponent {
  private readonly combined = inject(MultiwardenCombinedService);
  private readonly cipherService = inject(CipherService);
  private readonly dialogService = inject(DialogService);
  private readonly toastService = inject(ToastService);
  private readonly i18nService = inject(I18nService);
  private readonly router = inject(Router);

  static open(dialogService: DialogService) {
    return dialogService.open(MultiwardenTidyDialogComponent);
  }

  private readonly accounts = toSignal(this.combined.accounts$, { initialValue: [] });

  /** Every item of every unlocked account, with its account. */
  private readonly items = toSignal(
    this.combined.accounts$.pipe(
      map((accounts) => accounts.filter((a) => a.unlocked).map((a) => a.userId)),
      switchMap((userIds) =>
        userIds.length === 0
          ? of([] as OwnedCipher[])
          : combineLatest(
              userIds.map((userId) =>
                this.cipherService
                  .cipherViews$(userId)
                  .pipe(map((ciphers) => (ciphers ?? []).map((cipher) => ({ userId, cipher })))),
              ),
            ).pipe(map((lists) => lists.flat())),
      ),
    ),
  );

  protected readonly loading = computed(() => this.items() === undefined);
  protected readonly multipleAccounts = computed(
    () => this.accounts().filter((a) => a.unlocked).length > 1,
  );

  protected readonly duplicates = computed(() => findDuplicateGroups(this.items() ?? []));
  /** The merge of every group that can be merged. */
  protected readonly plans = computed(() =>
    this.duplicates()
      .map(planMerge)
      .filter((plan) => plan != null),
  );
  protected readonly oldPasswords = computed(() =>
    findOldPasswords(this.items() ?? [], OLD_PASSWORD_MONTHS),
  );
  protected readonly expiring = computed(() => findExpiring(this.items() ?? [], EXPIRING_DAYS));

  protected readonly showAll = signal<Record<string, boolean>>({});
  protected readonly preview = PREVIEW;
  protected readonly mergeAllKey = MERGE_ALL;
  protected readonly merging = signal<string | null>(null);

  protected shown<T>(section: string, list: readonly T[]): readonly T[] {
    return this.showAll()[section] ? list : list.slice(0, PREVIEW);
  }

  protected expand(section: string) {
    this.showAll.update((state) => ({ ...state, [section]: true }));
  }

  protected accountLabel(userId: UserId): string {
    return this.accounts().find((a) => a.userId === userId)?.email ?? "";
  }

  protected canMerge(group: DuplicateGroup): boolean {
    return planMerge(group) != null;
  }

  protected groupKey(group: DuplicateGroup): string {
    return `${group.site}|${group.username}`;
  }

  protected date(value: Date | null | undefined): string {
    return value ? new Date(value).toLocaleDateString() : "";
  }

  protected passwordDate(item: OwnedCipher): string {
    return this.date(passwordChangedAt(item.cipher));
  }

  /** Shows the item in the vault list: its account becomes active and the list searches for it. */
  protected async open(item: OwnedCipher) {
    this.dialogService.closeAll();
    await this.combined.activate(item.userId);
    await this.router.navigate(["/vault"], { queryParams: { search: item.cipher.name } });
  }

  protected async merge(group: DuplicateGroup) {
    const plan = planMerge(group);
    if (plan == null) {
      return;
    }
    await this.confirmAndMerge(
      [plan],
      this.groupKey(group),
      this.i18nService.t(
        "multiwardenMergeConfirm",
        plan.keep.cipher.name,
        String(plan.remove.length),
      ),
    );
  }

  protected async mergeAll() {
    const plans = this.plans();
    await this.confirmAndMerge(
      plans,
      MERGE_ALL,
      this.i18nService.t("multiwardenMergeAllConfirm", String(copiesToRemove(plans))),
    );
  }

  /** Asks once and then merges each group in turn. Stops at the first one that fails. */
  private async confirmAndMerge(plans: MergePlan[], key: string, content: string) {
    const confirmed = await this.dialogService.openSimpleDialog({
      title: { key: "multiwardenMergeTitle" },
      content,
      acceptButtonText: { key: "multiwardenMerge" },
      type: "warning",
    });
    if (!confirmed) {
      return;
    }

    this.merging.set(key);
    try {
      for (const plan of plans) {
        await this.carryOut(plan);
      }
      this.toastService.showToast({
        variant: "success",
        title: "",
        message: this.i18nService.t("multiwardenMerged", String(copiesToRemove(plans))),
      });
    } catch {
      this.toastService.showToast({
        variant: "error",
        title: "",
        message: this.i18nService.t("errorOccurred"),
      });
    } finally {
      this.merging.set(null);
    }
  }

  private async carryOut(plan: MergePlan) {
    const original = plan.keep.cipher;
    const edited = CipherView.fromJSON(JSON.parse(JSON.stringify(original)));
    applyMergeUris(edited, plan.uris);
    await this.cipherService.updateWithServer(edited, plan.keep.userId, original);
    await this.cipherService.softDeleteManyWithServer(
      plan.remove.map((item) => item.cipher.id),
      plan.keep.userId,
    );
  }
}

function copiesToRemove(plans: readonly MergePlan[]): number {
  return plans.reduce((count, plan) => count + plan.remove.length, 0);
}
