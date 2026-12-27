import { Injectable, inject } from "@angular/core";
import {
  combineLatest,
  concat,
  catchError,
  debounce,
  defer,
  distinctUntilChanged,
  map,
  Observable,
  of,
  scan,
  shareReplay,
  startWith,
  Subject,
  switchMap,
  timer,
} from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import {
  AccountHealthReport,
  buildAccountHealthReport,
  healthLogins,
  PasswordScore,
} from "@bitwarden/common/multiwarden/account-health";
import {
  applyMerge,
  DuplicateOverview,
  findDuplicateGroups,
  MergePlan,
  OwnedCipher,
  overviewDuplicates,
} from "@bitwarden/common/multiwarden/vault-tidy";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CipherId, UserId } from "@bitwarden/common/types/guid";
import { CipherRiskService } from "@bitwarden/common/vault/abstractions/cipher-risk.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { filterOutNullish } from "@bitwarden/common/vault/utils/observable-utilities";

import { MultiwardenAccount, MultiwardenCombinedService } from "../multiwarden-combined.service";
import { sameContent } from "../transfer/cipher-content";
import { fetchCipherFromServer } from "../transfer/fetch-cipher";

export type MultiwardenHealthState = {
  status: "scanning" | "ready" | "error";
  /** The latest finished report; kept while a vault change is being checked. */
  report: AccountHealthReport | null;
};

/** A sync changes many items one after another; they are checked together. */
const VAULT_CHANGE_DEBOUNCE_MS = 300;

/**
 * Multiwarden: what the Health pages of the extension and the desktop app show, for every unlocked
 * account together: password health and duplicate logins.
 *
 * Password strength and breach results are remembered per login revision, so a changed item is
 * the only one looked up again. Only those two numbers are kept, never a password.
 */
@Injectable({ providedIn: "root" })
export class MultiwardenHealthService {
  private readonly combined = inject(MultiwardenCombinedService);
  private readonly cipherService = inject(CipherService);
  private readonly apiService = inject(ApiService);
  private readonly cipherRiskService = inject(CipherRiskService);
  private readonly logService = inject(LogService);

  private readonly retries = new Subject<void>();
  private readonly scores = new Map<string, PasswordScore>();

  /** Every unlocked account. */
  readonly accounts$: Observable<MultiwardenAccount[]> = this.combined.accounts$.pipe(
    map((accounts) => accounts.filter((account) => account.unlocked)),
  );

  /** Every item of every unlocked account. Emits once all of them are decrypted. */
  private readonly items$: Observable<OwnedCipher[]> = this.accounts$.pipe(
    map((accounts) => accounts.map((account) => account.userId)),
    // Opening an item makes its account active, which must not start over.
    distinctUntilChanged((a, b) => a.join() === b.join()),
    switchMap((userIds) =>
      userIds.length === 0
        ? of<OwnedCipher[]>([])
        : combineLatest(
            userIds.map((userId) =>
              this.cipherService.cipherViews$(userId).pipe(
                filterOutNullish(),
                map((ciphers) => ciphers.map((cipher) => ({ userId, cipher }))),
              ),
            ),
          ).pipe(map((lists) => lists.flat())),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly duplicates$: Observable<DuplicateOverview> = this.items$.pipe(
    map((items) => overviewDuplicates(findDuplicateGroups(items))),
  );

  readonly passwords$: Observable<MultiwardenHealthState> = this.items$.pipe(
    debounce(() => timer(this.scores.size === 0 ? 0 : VAULT_CHANGE_DEBOUNCE_MS)),
    switchMap((items) =>
      this.retries.pipe(
        startWith(undefined),
        switchMap(() => this.check$(healthLogins(items))),
      ),
    ),
    scan(
      (previous, next) => ({ status: next.status, report: next.report ?? previous.report }),
      SCANNING,
    ),
    startWith(SCANNING),
  );

  /** Checks the passwords again after an error. */
  retry() {
    this.retries.next();
  }

  /**
   * Merges each group in turn: the kept copy gets what the other copies add to it, and those copies
   * move to the trash. Stops at the first group that fails.
   *
   * The copies are read from the server first: another device may have changed one since the last
   * sync, and then what the plan is based on is no longer true.
   */
  async merge(plans: readonly MergePlan[]): Promise<void> {
    for (const plan of plans) {
      const { userId } = plan.keep;
      const original = await this.fetchUnchanged(plan.keep);
      const removed: CipherView[] = [];
      for (const item of plan.remove) {
        removed.push(await this.fetchUnchanged(item));
      }
      const edited = applyMerge(
        CipherView.fromJSON(JSON.parse(JSON.stringify(original)))!,
        removed,
      );
      await this.cipherService.updateWithServer(edited, userId, original);
      await this.cipherService.softDeleteManyWithServer(
        removed.map((cipher) => cipher.id),
        userId,
      );
    }
  }

  /** The item as the server has it. Throws when it no longer is what the user was shown. */
  private async fetchUnchanged({ cipher, userId }: OwnedCipher): Promise<CipherView> {
    const current = await fetchCipherFromServer(this.apiService, cipher.id as CipherId, userId);
    const view = await this.cipherService.decrypt(current, userId);
    if (
      !sameContent(view, cipher) ||
      view.isDeleted ||
      (view.organizationId ?? null) !== (cipher.organizationId ?? null) ||
      attachmentIds(view) !== attachmentIds(cipher)
    ) {
      // So that the page shows the item as it is now.
      await this.cipherService.upsert(current.toCipherData(), userId);
      throw new Error("Multiwarden: an item was changed on another device");
    }
    return view;
  }

  private check$(logins: OwnedCipher[]): Observable<MultiwardenHealthState> {
    this.forgetAllBut(logins);
    const unknown = logins.filter((login) => !this.scores.has(scoreKey(login)));
    const report$ = defer(async (): Promise<MultiwardenHealthState> => {
      await this.lookUp(unknown);
      return {
        status: "ready",
        report: buildAccountHealthReport(logins, (login) => this.scores.get(scoreKey(login))!),
      };
    }).pipe(
      catchError((error: unknown) => {
        this.logService.error("Multiwarden: checking passwords failed", error);
        return of<MultiwardenHealthState>({ status: "error", report: null });
      }),
    );
    return unknown.length === 0 ? report$ : concat(of(SCANNING), report$);
  }

  /** Fills in the scores of `logins`. Throws when a breach lookup failed, keeping the others. */
  private async lookUp(logins: OwnedCipher[]): Promise<void> {
    const byAccount = new Map<UserId, OwnedCipher[]>();
    for (const login of logins) {
      byAccount.set(login.userId, [...(byAccount.get(login.userId) ?? []), login]);
    }
    let failure: string | undefined;
    for (const [userId, owned] of byAccount) {
      const byId = new Map(owned.map((login) => [login.cipher.id, login]));
      const results = await this.cipherRiskService.computeRiskForCiphers(
        owned.map((login) => login.cipher),
        userId,
        { checkExposed: true },
      );
      for (const result of results) {
        const login = byId.get(String(result.id));
        if (result.exposed_result.type === "Error") {
          failure ??= result.exposed_result.value;
        } else if (login) {
          this.scores.set(scoreKey(login), {
            strength: result.password_strength,
            exposedCount: result.exposed_result.type === "Found" ? result.exposed_result.value : 0,
          });
        }
      }
    }
    if (failure != null) {
      throw new Error(`Breach lookup failed: ${failure}`);
    }
  }

  /** Drops the scores of logins that changed, were removed or are in a locked account. */
  private forgetAllBut(logins: OwnedCipher[]) {
    const current = new Set(logins.map(scoreKey));
    for (const key of this.scores.keys()) {
      if (!current.has(key)) {
        this.scores.delete(key);
      }
    }
  }
}

const SCANNING: MultiwardenHealthState = Object.freeze({ status: "scanning", report: null });

/** A login's revision moves whenever it is saved, so this changes with its password. */
function scoreKey({ userId, cipher }: OwnedCipher): string {
  return `${userId}|${cipher.id}|${new Date(cipher.revisionDate ?? 0).getTime()}`;
}

function attachmentIds(cipher: CipherView): string {
  return (cipher.attachments ?? [])
    .map((attachment) => attachment.id)
    .sort()
    .join();
}
