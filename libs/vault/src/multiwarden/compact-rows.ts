import { inject, Signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { map, of } from "rxjs";

import { CompactModeService } from "@bitwarden/components";

import { VAULT_TABLE_ROW_HEIGHT } from "../components/vault-table-sizing";

/**
 * Multiwarden: the vault tables' row height in compact mode. The 2026 desktop redesign shows far
 * fewer items than before (community.bitwarden.com/t/96873); compact mode, which the desktop app
 * gets from Multiwarden's settings, brings the rows close to the old density.
 */
export const VAULT_TABLE_COMPACT_ROW_HEIGHT = 44;

/**
 * The row height a vault table should use, following compact mode where the client provides it.
 * Must be called in an injection context (a field initializer).
 */
export function vaultTableRowHeight(): Signal<number> {
  const compactMode = inject(CompactModeService, { optional: true });
  return toSignal(
    (compactMode?.enabled$ ?? of(false)).pipe(
      map((compact) => (compact ? VAULT_TABLE_COMPACT_ROW_HEIGHT : VAULT_TABLE_ROW_HEIGHT)),
    ),
    { initialValue: VAULT_TABLE_ROW_HEIGHT },
  );
}
