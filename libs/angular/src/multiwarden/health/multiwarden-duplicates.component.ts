import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";

import {
  DuplicateGroup,
  ManualReason,
  MergePlan,
  OwnedCipher,
  passwordDate,
} from "@bitwarden/common/multiwarden/vault-tidy";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { UserId } from "@bitwarden/common/types/guid";
import {
  AvatarModule,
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

import { IconComponent as AppVaultIconComponent } from "../../vault/components/icon.component";
import { MultiwardenAccount } from "../multiwarden-combined.service";

import { MultiwardenHealthService } from "./multiwarden-health.service";

/** What `merging` holds while every group is being merged. */
const MERGE_ALL = "*";

type ReadyEntry = { group: DuplicateGroup; plan: MergePlan };

/**
 * Multiwarden: the duplicate logins on the Health pages of the extension and the desktop app.
 * Those that can be merged are listed under the account they are in; the others say why not.
 */
@Component({
  selector: "app-multiwarden-duplicates",
  templateUrl: "multiwarden-duplicates.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    AppVaultIconComponent,
    AvatarModule,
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
export class MultiwardenDuplicatesComponent {
  private readonly health = inject(MultiwardenHealthService);
  private readonly dialogService = inject(DialogService);
  private readonly toastService = inject(ToastService);
  private readonly i18nService = inject(I18nService);

  /** A copy was chosen; the app decides how to show it. */
  readonly openItem = output<OwnedCipher>();

  protected readonly duplicates = toSignal(this.health.duplicates$);
  private readonly accounts = toSignal(this.health.accounts$, { initialValue: [] });

  protected readonly mergeAllKey = MERGE_ALL;
  protected readonly merging = signal<string | null>(null);
  private readonly opened = signal<ReadonlySet<string>>(new Set());

  private readonly reasonKeys: Record<ManualReason, string> = {
    password: "multiwardenReasonPassword",
    accounts: "multiwardenReasonAccounts",
    organization: "multiwardenReasonOrganization",
    details: "multiwardenReasonDetails",
  };

  /** What can be merged, per account. The account is named only when there are several. */
  protected readonly readyByAccount = computed(() => {
    const sections = new Map<UserId, ReadyEntry[]>();
    for (const entry of this.duplicates()?.ready ?? []) {
      const userId = entry.plan.keep.userId;
      sections.set(userId, [...(sections.get(userId) ?? []), entry]);
    }
    return [...sections].map(([userId, entries]) => ({
      userId,
      entries,
      account: this.accountById(userId),
    }));
  });

  protected reasonKey(reason: ManualReason): string {
    return this.reasonKeys[reason];
  }

  protected key(group: DuplicateGroup): string {
    return `${group.site}|${group.username.toLowerCase()}`;
  }

  protected isOpen(group: DuplicateGroup): boolean {
    return this.opened().has(this.key(group));
  }

  protected toggle(group: DuplicateGroup) {
    const key = this.key(group);
    this.opened.update((opened) => {
      const next = new Set(opened);
      if (!next.delete(key)) {
        next.add(key);
      }
      return next;
    });
  }

  protected accountOf(item: OwnedCipher): MultiwardenAccount | undefined {
    return this.accountById(item.userId);
  }

  protected accountsOf(group: DuplicateGroup): MultiwardenAccount[] {
    return [...new Set(group.items.map((item) => item.userId))]
      .map((userId) => this.accountById(userId))
      .filter((account) => account != null);
  }

  private accountById(userId: UserId): MultiwardenAccount | undefined {
    const accounts = this.accounts();
    return accounts.length > 1 ? accounts.find((account) => account.userId === userId) : undefined;
  }

  protected readonly passwordDate = passwordDate;

  protected date(value: Date | null | undefined): string {
    return value ? new Date(value).toLocaleDateString() : "";
  }

  protected async merge(group: DuplicateGroup, plan: MergePlan) {
    await this.confirmAndMerge(
      [plan],
      this.key(group),
      this.i18nService.t(
        "multiwardenMergeConfirm",
        plan.keep.cipher.name,
        String(plan.remove.length),
      ),
    );
  }

  protected async mergeAll() {
    const plans = (this.duplicates()?.ready ?? []).map((entry) => entry.plan);
    await this.confirmAndMerge(
      plans,
      MERGE_ALL,
      this.i18nService.t("multiwardenMergeAllConfirm", String(copiesToRemove(plans))),
    );
  }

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
      await this.health.merge(plans);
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
}

function copiesToRemove(plans: readonly MergePlan[]): number {
  return plans.reduce((count, plan) => count + plan.remove.length, 0);
}
