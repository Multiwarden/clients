import { DOCUMENT } from "@angular/common";
import { Injectable, inject } from "@angular/core";
import {
  ObservedValueOf,
  Observable,
  combineLatest,
  distinctUntilChanged,
  filter,
  firstValueFrom,
  map,
  of,
  shareReplay,
  switchMap,
  timeout,
} from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AvatarService } from "@bitwarden/common/auth/abstractions/avatar.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { accountLabel, AccountOptionsMap } from "@bitwarden/common/multiwarden/account-options";
import {
  getMultiAccountScope,
  MultiAccountScope,
  registerMultiAccountScope,
} from "@bitwarden/common/multiwarden/multi-account-scope";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { UserId } from "@bitwarden/common/types/guid";

import { MultiwardenPlatform } from "./multiwarden-platform";

type AccountsSnapshot = [
  ObservedValueOf<AccountService["accounts$"]>,
  ObservedValueOf<AuthService["authStatuses$"]>,
  ObservedValueOf<AccountService["activeAccount$"]>,
  AccountOptionsMap,
];

/** A signed-in account, as Multiwarden shows it (avatar, name, lock state). */
export type MultiwardenAccount = {
  userId: UserId;
  email: string;
  /** For the initials: the user's own name for the account, else the profile's name or email. */
  name: string;
  /** What the account is called on screen: the user's own name for it, or its email address. */
  label: string;
  /** Whether the account's items may be suggested on websites. */
  autofill: boolean;
  avatarColor: string | null;
  /** The host name of the account's server. */
  server?: string;
  unlocked: boolean;
  active: boolean;
};

/**
 * Multiwarden: combined mode, shared by the clients (see MultiwardenPlatform for what each
 * client supplies).
 *
 * In combined mode the vault shows every unlocked account's items at once. Bitwarden's own pages
 * and menus still work on "the active account", so before acting on an item Multiwarden quietly
 * makes that item's account active (no sync, no navigation). Combined mode itself stays on until
 * a single account is chosen in the account menu.
 */
@Injectable({ providedIn: "root" })
export class MultiwardenCombinedService {
  // Optional so that upstream component tests, which render pages with only the services those
  // pages need, still work; without them combined mode is simply off.
  private readonly accountService = inject(AccountService, { optional: true });
  private readonly authService = inject(AuthService, { optional: true });
  private readonly avatarService = inject(AvatarService, { optional: true });
  private readonly environmentService = inject(EnvironmentService, { optional: true });
  private readonly platform = inject(MultiwardenPlatform, { optional: true });
  private readonly available =
    this.accountService != null &&
    this.authService != null &&
    this.avatarService != null &&
    this.platform != null;

  readonly scope: MultiAccountScope | undefined;

  /** Every signed-in account, in the account switcher's order. */
  private readonly snapshot$: Observable<AccountsSnapshot> = this.available
    ? combineLatest([
        this.accountService!.accounts$,
        this.authService!.authStatuses$,
        this.accountService!.activeAccount$,
        this.platform!.accountOptions$ ?? of({}),
      ])
    : of<AccountsSnapshot>([{}, {}, null, {}]);

  readonly accounts$: Observable<MultiwardenAccount[]> = this.snapshot$.pipe(
    switchMap(async ([accounts, statuses, active, options]) =>
      Promise.all(
        Object.entries(accounts ?? {})
          .filter(([id]) => statuses?.[id as UserId] !== AuthenticationStatus.LoggedOut)
          .map(async ([id, info]): Promise<MultiwardenAccount> => {
            const userId = id as UserId;
            return {
              userId,
              email: info?.email ?? "",
              name: options[userId]?.name || info?.name || info?.email || "",
              label: accountLabel(options[userId], info?.email ?? ""),
              autofill: options[userId]?.autofill !== false,
              avatarColor: await firstValueFrom(this.avatarService!.getUserAvatarColor$(userId)),
              server: await this.serverOf(userId),
              unlocked: statuses?.[userId] === AuthenticationStatus.Unlocked,
              active: active?.id === userId,
            };
          }),
      ),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** Combined mode is on, and there is more than one signed-in account to combine. */
  readonly enabled$: Observable<boolean> = this.available
    ? combineLatest([this.platform!.combinedMode$, this.accountService!.accounts$]).pipe(
        map(([combined, accounts]) => combined && Object.keys(accounts ?? {}).length > 1),
        distinctUntilChanged(),
        shareReplay({ bufferSize: 1, refCount: true }),
      )
    : of(false);

  /**
   * The accounts whose items the vault shows: every unlocked account in combined mode,
   * otherwise only the active one. The order doesn't follow the active account, so quietly
   * activating an item's account doesn't reload the list.
   */
  readonly userIds$: Observable<UserId[]> = this.enabled$.pipe(
    switchMap((enabled) =>
      enabled
        ? this.accounts$.pipe(
            map((accounts) => accounts.filter((a) => a.unlocked).map((a) => a.userId)),
          )
        : (this.accountService?.activeAccount$ ?? of(null)).pipe(
            map((account) => (account?.id ? [account.id] : [])),
          ),
    ),
    distinctUntilChanged((a, b) => a.length === b.length && a.every((id, i) => id === b[i])),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  private async serverOf(userId: UserId): Promise<string | undefined> {
    const environment$ = this.environmentService?.getEnvironment$(userId);
    return environment$ && (await firstValueFrom(environment$))?.getHostname();
  }

  constructor() {
    if (!this.available) {
      return;
    }
    this.scope =
      getMultiAccountScope() ??
      new MultiAccountScope(
        this.accountService!,
        this.authService!,
        this.platform!.accountOptions$ ?? of({}),
      );
    registerMultiAccountScope(this.scope);
    this.trackRowInteractions(inject(DOCUMENT));
  }

  /**
   * Bitwarden's row actions (fill, copy, menus) act on the active account. Pressing or focusing
   * anything inside a row whose badge names a cipher makes that cipher's account active first. An
   * open item drawer does the same for the account it names, as the list next to it stays usable.
   */
  private trackRowInteractions(doc: Document) {
    const handler = (event: Event) => {
      const cipherId = cipherIdForEvent(event);
      const userId = dialogAccountForEvent(event);
      if (cipherId) {
        void this.prepareFor(cipherId);
      } else if (userId) {
        void this.activateUnlocked(userId);
      }
    };
    doc.addEventListener("pointerdown", handler, { capture: true });
    doc.addEventListener("focusin", handler, { capture: true });
  }

  /**
   * Remembers whose item is shown. An item that several accounts share stays with the first one,
   * unless that account isn't shown any more, for example because it was locked.
   */
  private rememberShown(id: string, userId: UserId, shown: readonly UserId[]) {
    const owner = this.scope?.ownerOf(id);
    if (owner == null || !shown.includes(owner)) {
      this.scope?.remember(id, userId);
    }
  }

  /** Merges per-account lists, active account first, keeping one copy of items shared by both. */
  mergeForUsers<T extends { id?: unknown }>(
    load: (userId: UserId) => Observable<T[]>,
  ): Observable<T[]> {
    return this.userIds$.pipe(
      switchMap((userIds) => {
        if (userIds.length === 0) {
          return of<T[]>([]);
        }
        return combineLatest(
          userIds.map((userId) =>
            load(userId).pipe(
              map((items) => {
                for (const item of items ?? []) {
                  const id = idOf(item);
                  if (id) {
                    this.rememberShown(id, userId, userIds);
                  }
                }
                return items ?? [];
              }),
            ),
          ),
        ).pipe(
          map((lists) => {
            const seen = new Set<string>();
            const merged: T[] = [];
            for (const item of lists.flat()) {
              const id = idOf(item);
              if (id) {
                if (seen.has(id)) {
                  continue;
                }
                seen.add(id);
              }
              merged.push(item);
            }
            return merged;
          }),
        );
      }),
    );
  }

  /**
   * Folders for the vault. In combined mode: the folders of every unlocked account, each named
   * "account · folder" (the prefix keeps equally named folders apart and nested folders grouped
   * per account), with one "no folder" entry (no id) kept for all accounts at the end. Each
   * folder's account is remembered, so {@link prepareFor} works with folder ids too.
   * Otherwise: `load(activeUserId)`, unchanged.
   */
  folders$<T extends { id?: unknown; name: string }>(
    activeUserId: UserId,
    load: (userId: UserId) => Observable<T[]>,
  ): Observable<T[]> {
    return this.enabled$.pipe(
      switchMap((enabled) => {
        if (!enabled) {
          return load(activeUserId);
        }
        return this.userIds$.pipe(
          switchMap((userIds) =>
            userIds.length === 0
              ? of<T[]>([])
              : combineLatest([
                  this.accounts$,
                  combineLatest(userIds.map((userId) => load(userId))),
                ]).pipe(
                  map(([accounts, perAccount]) => {
                    const merged: T[] = [];
                    let noFolder: T | undefined;
                    perAccount.forEach((folders, index) => {
                      const userId = userIds[index];
                      const label = folderLabel(accounts.find((a) => a.userId === userId));
                      for (const folder of folders ?? []) {
                        const id = idOf(folder);
                        if (!id) {
                          noFolder ??= folder;
                          continue;
                        }
                        this.rememberShown(id, userId, userIds);
                        merged.push(
                          Object.assign(Object.create(Object.getPrototypeOf(folder)), folder, {
                            name: `${label} · ${folder.name}`,
                          }),
                        );
                      }
                    });
                    return noFolder ? [...merged, noFolder] : merged;
                  }),
                ),
          ),
        );
      }),
    );
  }

  /**
   * What the vault shows of `load`: in combined mode, merged from every unlocked account (see
   * {@link mergeForUsers}). Otherwise `load(activeUserId)`, unchanged.
   */
  shown$<T extends { id?: unknown }>(
    activeUserId: UserId,
    load: (userId: UserId) => Observable<T[]>,
  ): Observable<T[]> {
    return this.enabled$.pipe(
      switchMap((enabled) => (enabled ? this.mergeForUsers(load) : load(activeUserId))),
    );
  }

  /**
   * Whether `check` holds for every account the vault shows, for what is only hidden when no shown
   * account has it. Outside combined mode: `check(activeUserId)`, unchanged.
   */
  everyAccount$(
    activeUserId: UserId,
    check: (userId: UserId) => Observable<boolean>,
  ): Observable<boolean> {
    return this.enabled$.pipe(
      switchMap((enabled) =>
        enabled ? this.userIds$.pipe(filter((userIds) => userIds.length > 0)) : of([activeUserId]),
      ),
      switchMap((userIds) =>
        combineLatest(userIds.map(check)).pipe(map((results) => results.every(Boolean))),
      ),
    );
  }

  /** Whether `check` holds for any account the vault shows, for what those accounts share. */
  anyAccount$(check: (userId: UserId) => Observable<boolean>): Observable<boolean> {
    return this.userIds$.pipe(
      switchMap((userIds) =>
        userIds.length === 0
          ? of(false)
          : combineLatest(userIds.map(check)).pipe(map((results) => results.some(Boolean))),
      ),
      distinctUntilChanged(),
    );
  }

  /**
   * A test for whether `check` holds for the account of every given item. Items without a known
   * account count as the active account's, and so does every item outside combined mode.
   */
  everyOwner$(
    check: (userId: UserId) => Observable<boolean>,
  ): Observable<(itemIds: readonly string[]) => boolean> {
    const active$ = this.accountService?.activeAccount$ ?? of(null);
    return combineLatest([this.enabled$, this.userIds$]).pipe(
      switchMap(([enabled, userIds]) =>
        combineLatest([
          active$,
          userIds.length === 0
            ? of<UserId[]>([])
            : combineLatest(userIds.map(check)).pipe(
                map((results) => userIds.filter((_, index) => results[index])),
              ),
        ]).pipe(
          map(
            ([active, passing]) =>
              (itemIds: readonly string[]) =>
                itemIds.every((id) => {
                  const owner = (enabled ? this.scope?.ownerOf(id) : undefined) ?? active?.id;
                  return owner != null && passing.includes(owner);
                }),
          ),
        ),
      ),
    );
  }

  /**
   * Runs `act` once per account for the given item or folder ids, with that account made active
   * first, and resolves to whether every call succeeded. Ids without a known account go with the
   * active account. Outside combined mode this is a single call with all ids.
   */
  async forEachOwner(ids: string[], act: (ids: string[]) => Promise<boolean>): Promise<boolean> {
    if (!(await firstValueFrom(this.enabled$))) {
      return act(ids);
    }
    // Ids without a known account first, while the account that was active stays active.
    const groups = new Map<UserId | undefined, string[]>([[undefined, []]]);
    for (const id of ids) {
      const owner = this.scope?.ownerOf(id) ?? undefined;
      groups.set(owner, [...(groups.get(owner) ?? []), id]);
    }
    let ok = true;
    for (const [owner, group] of groups) {
      if (group.length === 0) {
        continue;
      }
      await this.activate(owner);
      ok = (await act(group)) && ok;
    }
    return ok;
  }

  /**
   * Whether the given items are all in one account, so that an action that needs one account, such
   * as moving items to a folder, can run on them together.
   */
  haveOneOwner(ids: readonly string[]): boolean {
    return new Set(ids.map((id) => this.scope?.ownerOf(id)).filter((id) => id != null)).size <= 1;
  }

  /**
   * The accounts of the given items, each once. Undefined stands for the active account: that of
   * items without a known account, and of every item outside combined mode.
   */
  async ownersOf(ids: readonly string[]): Promise<(UserId | undefined)[]> {
    const enabled = await firstValueFrom(this.enabled$);
    return [...new Set(ids.map((id) => (enabled ? this.scope?.ownerOf(id) : undefined)))];
  }

  /** The account an item belongs to, as shown on its badge. */
  accountFor$(cipherId: string | null | undefined): Observable<MultiwardenAccount | undefined> {
    return combineLatest([this.enabled$, this.accounts$]).pipe(
      map(([enabled, accounts]) => {
        if (!enabled) {
          return undefined;
        }
        const owner = this.scope?.ownerOf(cipherId);
        return accounts.find((a) => a.userId === owner);
      }),
    );
  }

  /** In combined mode, the account that Bitwarden's own pages act on. */
  readonly activeAccount$: Observable<MultiwardenAccount | undefined> = combineLatest([
    this.enabled$,
    this.accounts$,
  ]).pipe(map(([enabled, accounts]) => (enabled ? accounts.find((a) => a.active) : undefined)));

  /** Turns combined mode on or off. Turning it on makes sure an unlocked account is active. */
  async setCombined(on: boolean): Promise<void> {
    if (!this.available) {
      return;
    }
    await this.platform!.setCombinedMode(on);
    if (on) {
      const accounts = await firstValueFrom(this.accounts$);
      const active = accounts.find((a) => a.active);
      if (!active?.unlocked) {
        const firstUnlocked = accounts.find((a) => a.unlocked);
        if (firstUnlocked) {
          await this.activate(firstUnlocked.userId);
        }
      }
    }
  }

  /** {@link activate}, unless the account has been locked or logged out. */
  private async activateUnlocked(userId: UserId): Promise<void> {
    if (await this.scope?.isUnlocked(userId)) {
      await this.activate(userId);
    }
  }

  /** Whether `userId` is the active account now. {@link accounts$} can be a moment behind. */
  async isActive(userId: UserId): Promise<boolean> {
    return (
      this.available && (await firstValueFrom(this.accountService!.activeAccount$))?.id === userId
    );
  }

  /** Quietly makes `userId` the active account, if it isn't already. */
  async activate(userId: UserId | null | undefined): Promise<void> {
    if (userId == null || !this.available) {
      return;
    }
    const active = await firstValueFrom(this.accountService!.activeAccount$);
    if (active?.id === userId) {
      return;
    }
    const switched = firstValueFrom(
      this.accountService!.activeAccount$.pipe(
        filter((account) => account?.id === userId),
        timeout({ first: 3000, with: () => of(null) }),
      ),
    );
    this.platform!.requestActivation(userId);
    await switched;
  }

  /**
   * Makes the item's account active for a window that was opened for this one item, also outside
   * combined mode: autofill offers the items of every unlocked account there too. The window
   * doesn't know the owner yet, so the background passes it on.
   */
  async prepareForOwner(cipherId: string, userId: UserId): Promise<void> {
    if (await this.scope?.isUnlocked(userId)) {
      this.scope?.remember(cipherId, userId);
      await this.activate(userId);
    }
  }

  /** In combined mode, makes the item's account active before something acts on it. */
  async prepareFor(cipherId: string | null | undefined): Promise<void> {
    if (!(await firstValueFrom(this.enabled$))) {
      return;
    }
    await this.activate(this.scope?.ownerOf(cipherId));
  }
}

/** How a folder names its account in combined mode: its own name, or the email up to the "@". */
function folderLabel(account: MultiwardenAccount | undefined): string {
  return account == null || account.label !== account.email
    ? (account?.label ?? "")
    : account.email.split("@")[0];
}

function idOf(item: { id?: unknown }): string | undefined {
  return item.id == null ? undefined : String(item.id);
}

const BADGE_SELECTOR = "[data-multiwarden-cipher]";

/** The account that the banner of the dialog or drawer an event happened in names. */
function dialogAccountForEvent(event: Event): UserId | undefined {
  const dialog = event.target instanceof Element ? event.target.closest("bit-dialog") : null;
  const banner = dialog?.querySelector("[data-multiwarden-user]");
  return (banner?.getAttribute("data-multiwarden-user") as UserId | null) ?? undefined;
}

/** The cipher of the row an event happened in: the nearest ancestor holding exactly one badge. */
function cipherIdForEvent(event: Event): string | undefined {
  let node = event.target instanceof Element ? event.target : null;
  while (node && node !== node.ownerDocument.body) {
    const badges = node.querySelectorAll(BADGE_SELECTOR);
    if (badges.length > 1) {
      return undefined;
    }
    if (badges.length === 1) {
      return badges[0].getAttribute("data-multiwarden-cipher") ?? undefined;
    }
    node = node.parentElement;
  }
  return undefined;
}
