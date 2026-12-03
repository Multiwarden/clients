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
  DialogService,
  IconModule,
  ItemModule,
  SectionComponent,
  SectionHeaderComponent,
  ToastService,
  TypographyModule,
} from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

import { PopOutComponent } from "../../platform/popup/components/pop-out.component";
import { PopupHeaderComponent } from "../../platform/popup/layout/popup-header.component";
import { PopupPageComponent } from "../../platform/popup/layout/popup-page.component";

/** Passwords older than this many months are listed as old. */
const OLD_PASSWORD_MONTHS = 12;
/** Items whose "Expires" date falls within this many days are listed. */
const EXPIRING_DAYS = 30;
/** How many entries a section shows before "Show all". */
const PREVIEW = 5;

/**
 * Multiwarden: Settings → Tidy up vault. Duplicates across every unlocked account (with a merge
 * for copies in the same account), passwords that haven't changed in a year, and items whose
 * "Expires" field says they are due.
 */
@Component({
  templateUrl: "multiwarden-tidy.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PopupPageComponent,
    PopupHeaderComponent,
    PopOutComponent,
    AppVaultIconComponent,
    BadgeModule,
    ButtonModule,
    IconModule,
    ItemModule,
    SectionComponent,
    SectionHeaderComponent,
    TypographyModule,
    I18nPipe,
  ],
})
export class MultiwardenTidyComponent {
  private readonly combined = inject(MultiwardenCombinedService);
  private readonly cipherService = inject(CipherService);
  private readonly dialogService = inject(DialogService);
  private readonly toastService = inject(ToastService);
  private readonly i18nService = inject(I18nService);
  private readonly router = inject(Router);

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
  protected readonly oldPasswords = computed(() =>
    findOldPasswords(this.items() ?? [], OLD_PASSWORD_MONTHS),
  );
  protected readonly expiring = computed(() => findExpiring(this.items() ?? [], EXPIRING_DAYS));

  protected readonly showAll = signal<Record<string, boolean>>({});
  protected readonly preview = PREVIEW;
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

  protected async open(item: OwnedCipher) {
    await this.combined.activate(item.userId);
    await this.router.navigate(["/view-cipher"], {
      queryParams: { cipherId: item.cipher.id, type: item.cipher.type },
    });
  }

  protected async merge(group: DuplicateGroup) {
    const plan = planMerge(group);
    if (plan == null) {
      return;
    }
    const confirmed = await this.dialogService.openSimpleDialog({
      title: { key: "multiwardenMergeTitle" },
      content: this.i18nService.t(
        "multiwardenMergeConfirm",
        plan.keep.cipher.name,
        String(plan.remove.length),
      ),
      acceptButtonText: { key: "multiwardenMerge" },
      type: "warning",
    });
    if (!confirmed) {
      return;
    }

    this.merging.set(this.groupKey(group));
    try {
      const original = plan.keep.cipher;
      const edited = CipherView.fromJSON(JSON.parse(JSON.stringify(original)));
      applyMergeUris(edited, plan.uris);
      await this.cipherService.updateWithServer(edited, plan.keep.userId, original);
      await this.cipherService.softDeleteManyWithServer(
        plan.remove.map((item) => item.cipher.id),
        plan.keep.userId,
      );
      this.toastService.showToast({
        variant: "success",
        title: "",
        message: this.i18nService.t("multiwardenMerged", String(plan.remove.length)),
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
}
