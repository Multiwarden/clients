// FIXME: Update this file to be type safe and remove this and next line
// @ts-strict-ignore
import { CommonModule } from "@angular/common";
import { Component, viewChild, input, inject } from "@angular/core";
import { combineLatest, firstValueFrom } from "rxjs";

import { PremiumBadgeComponent } from "@bitwarden/angular/billing/components/premium-badge";
import { MultiwardenArchiveService } from "@bitwarden/angular/multiwarden";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { NavigationModule, A11yTitleDirective } from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";
import { VaultFilter, CipherStatus, CipherTypeFilter } from "@bitwarden/vault";

// FIXME(https://bitwarden.atlassian.net/browse/CL-764): Migrate to OnPush
// eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection
@Component({
  selector: "app-status-filter",
  templateUrl: "status-filter.component.html",
  imports: [CommonModule, A11yTitleDirective, NavigationModule, PremiumBadgeComponent, I18nPipe],
})
export class StatusFilterComponent {
  // Multiwarden: in combined mode, the archive of every unlocked account.
  private multiwardenArchive = inject(MultiwardenArchiveService);

  protected readonly activeFilter = input.required<VaultFilter>();

  private readonly premiumBadgeComponent = viewChild(PremiumBadgeComponent);

  protected readonly archiveFilter: CipherTypeFilter = {
    id: "archive",
    name: "archiveNoun",
    type: "archive",
    icon: "bwi-archive",
  };
  protected readonly trashFilter: CipherTypeFilter = {
    id: "trash",
    name: "trash",
    type: "trash",
    icon: "bwi-trash",
  };

  protected applyFilter(filterType: CipherStatus) {
    let filter: CipherTypeFilter | null = null;
    if (filterType === "archive") {
      filter = this.archiveFilter;
    } else if (filterType === "trash") {
      filter = this.trashFilter;
    }

    if (filter) {
      this.activeFilter().selectedCipherTypeNode = new TreeNode<CipherTypeFilter>(filter, null);
    }
  }

  protected canArchive$ = this.multiwardenArchive.canArchive$;

  // Multiwarden: hidden with "Hide Premium notices" when it only leads to an upgrade.
  protected archiveNeedsUpgrade$ = this.multiwardenArchive.needsUpgrade$;

  protected hasArchivedCiphers$ = this.multiwardenArchive.hasItems$;

  protected async handleArchiveFilter(event: Event) {
    const [canArchive, hasArchivedCiphers] = await firstValueFrom(
      combineLatest([this.canArchive$, this.hasArchivedCiphers$]),
    );

    if (canArchive || hasArchivedCiphers) {
      this.applyFilter("archive");
    } else {
      await this.premiumBadgeComponent()?.promptForPremium(event);
    }
  }
}
