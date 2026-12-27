import { UserId } from "../types/guid";

/**
 * Multiwarden: what the user set for one of their accounts, on this device only. Nothing here is
 * sent to a server, so an organization never sees the name.
 */
export type AccountOptions = {
  /** The user's own name for the account, shown instead of its email address. */
  name?: string;
  /** False when the account's items must not be suggested on websites. Default: suggested. */
  autofill?: boolean;
};

export type AccountOptionsMap = Readonly<Partial<Record<UserId, AccountOptions>>>;

export const MAX_ACCOUNT_NAME_LENGTH = 40;

/** The account's own name, or its email address when it has none. */
export function accountLabel(options: AccountOptions | undefined, email: string): string {
  return options?.name || email;
}

/** `current` with the changes for one account. Options that are back at their default are dropped. */
export function withAccountOptions(
  current: AccountOptionsMap,
  userId: UserId,
  changes: AccountOptions,
): AccountOptionsMap {
  const merged = { ...current[userId], ...changes };
  const name = merged.name?.trim().slice(0, MAX_ACCOUNT_NAME_LENGTH);
  const options: AccountOptions = {
    ...(name ? { name } : {}),
    ...(merged.autofill === false ? { autofill: false } : {}),
  };
  const next: Partial<Record<UserId, AccountOptions>> = { ...current };
  if (Object.keys(options).length > 0) {
    next[userId] = options;
  } else {
    delete next[userId];
  }
  return next;
}
