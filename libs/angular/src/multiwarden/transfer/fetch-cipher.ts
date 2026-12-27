import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { CipherId, UserId } from "@bitwarden/common/types/guid";
import { CipherData } from "@bitwarden/common/vault/models/data/cipher.data";
import { Cipher } from "@bitwarden/common/vault/models/domain/cipher";
import { CipherResponse } from "@bitwarden/common/vault/models/response/cipher.response";

/**
 * Multiwarden: an account's item as the server has it now, which can be newer than what this
 * device last synced.
 */
export async function fetchCipherFromServer(
  apiService: ApiService,
  cipherId: CipherId,
  userId: UserId,
): Promise<Cipher> {
  const response = await apiService.send("GET", `/ciphers/${cipherId}`, null, userId, true);
  return new Cipher(new CipherData(new CipherResponse(response)));
}
