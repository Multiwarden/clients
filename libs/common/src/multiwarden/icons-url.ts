import { firstValueFrom, map, Observable } from "rxjs";

import { EnvironmentService } from "../platform/abstractions/environment.service";

import { getMultiAccountScope } from "./multi-account-scope";

/**
 * Multiwarden: the icon server of the account that owns an item. The host names of an item's
 * websites only go to that account's own server, not to the active account's. An item without a
 * known account uses the active account's, as upstream does.
 */
export function iconsUrlFor$(
  environmentService: EnvironmentService,
  cipherId: string | null | undefined,
): Observable<string | null> {
  const owner = getMultiAccountScope()?.ownerOf(cipherId);
  const environment$ = owner
    ? environmentService.getEnvironment$(owner)
    : environmentService.environment$;
  return environment$.pipe(map((environment) => environment?.getIconsUrl() ?? null));
}

/** The current value of {@link iconsUrlFor$}. */
export function iconsUrlFor(
  environmentService: EnvironmentService,
  cipherId: string | null | undefined,
): Promise<string | null> {
  return firstValueFrom(iconsUrlFor$(environmentService, cipherId));
}
