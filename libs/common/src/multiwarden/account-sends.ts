import { concatMap, Observable } from "rxjs";

import { StateProvider } from "../platform/state";
import { Send } from "../tools/send/models/domain/send";
import { SendView } from "../tools/send/models/view/send.view";
import { SEND_USER_ENCRYPTED } from "../tools/send/services/key-definitions";
import { SendDecryptionService } from "../tools/send/services/send-decryption.service";
import { UserId } from "../types/guid";

/**
 * Multiwarden: the Sends of the given account, which must be unlocked, and again whenever they
 * change. Bitwarden's SendService only knows the Sends of the active account.
 */
export function accountSends$(
  stateProvider: StateProvider,
  sendDecryptionService: SendDecryptionService,
  userId: UserId,
): Observable<SendView[]> {
  return stateProvider.getUser(userId, SEND_USER_ENCRYPTED).state$.pipe(
    concatMap((sends) =>
      sendDecryptionService.decryptSends(
        Object.values(sends ?? {}).map((data) => new Send(data)),
        userId,
      ),
    ),
  );
}
