import { inject, Injectable } from "@angular/core";
import { firstValueFrom } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { restrictionsOf$ } from "@bitwarden/common/multiwarden/restricted-items";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CipherId, UserId } from "@bitwarden/common/types/guid";
import { CipherSdkService } from "@bitwarden/common/vault/abstractions/cipher-sdk.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherData } from "@bitwarden/common/vault/models/data/cipher.data";
import { Cipher } from "@bitwarden/common/vault/models/domain/cipher";
import { CipherRequest } from "@bitwarden/common/vault/models/request/cipher.request";
import { CipherResponse } from "@bitwarden/common/vault/models/response/cipher.response";
import { AttachmentView } from "@bitwarden/common/vault/models/view/attachment.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { RestrictedItemTypesService } from "@bitwarden/common/vault/services/restricted-item-types.service";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { isCipherGetAttachmentDownloadUrlError } from "@bitwarden/sdk-internal";

import { MultiwardenAccount } from "../multiwarden-combined.service";

import { sameContent } from "./cipher-content";

export const TransferResult = Object.freeze({
  Copied: "copied",
  Moved: "moved",
  /** The copy is complete, but the original is still in its account. */
  OriginalKept: "originalKept",
  /** Nothing changed: the original is untouched and there is no copy. */
  Failed: "failed",
  /** The original is untouched, but an incomplete copy could not be removed. */
  FailedWithLeftover: "failedWithLeftover",
} as const);
export type TransferResult = (typeof TransferResult)[keyof typeof TransferResult];

type File = { name: string; data: Uint8Array };

/**
 * Multiwarden: copies an item to another unlocked account, or moves it there. The item is decrypted
 * on this device and encrypted again with the other account's key, so it works across servers too.
 * The original is only ever put in the trash, and only after the copy on the server was read back
 * and found complete.
 */
@Injectable({ providedIn: "root" })
export class MultiwardenTransferService {
  private readonly apiService = inject(ApiService);
  private readonly cipherService = inject(CipherService);
  private readonly cipherSdkService = inject(CipherSdkService);
  private readonly policyService = inject(PolicyService);
  private readonly restrictedItemTypesService = inject(RestrictedItemTypesService);
  private readonly logService = inject(LogService);

  /** The accounts that may hold a personal copy of `cipher`, going by their own organizations. */
  async allowedTargets(
    cipher: CipherViewLike,
    accounts: MultiwardenAccount[],
  ): Promise<MultiwardenAccount[]> {
    const personal = { type: cipher.type, organizationId: undefined } as CipherViewLike;
    const allowed = await Promise.all(
      accounts.map(async ({ userId }) => {
        const [noPersonalItems, restrictions] = await Promise.all([
          firstValueFrom(
            this.policyService.policyAppliesToUser$(PolicyType.OrganizationDataOwnership, userId),
          ),
          firstValueFrom(restrictionsOf$(this.restrictedItemTypesService, userId)),
        ]);
        return (
          !noPersonalItems &&
          !this.restrictedItemTypesService.isCipherRestricted(personal, restrictions)
        );
      }),
    );
    return accounts.filter((_, index) => allowed[index]);
  }

  /** Copies the item from `source` to `target`, and with `move` then trashes the original. */
  async transfer(
    cipherId: CipherId,
    source: UserId,
    target: UserId,
    move: boolean,
  ): Promise<TransferResult> {
    let copyId: CipherId | undefined;
    let original: Cipher;
    try {
      original = await this.fetchCipher(cipherId, source);
      if (move && original.organizationId != null) {
        throw new Error("Items of an organization can only be copied");
      }
      const view = await this.cipherService.decrypt(original, source);
      // Every file is read before anything is written.
      const files = await this.readFiles(cipherId, view.attachments, source);

      copyId = await this.create(await this.cipherService.decrypt(original, source), target);
      let stored = await this.cipherService.get(copyId, target);
      for (const file of files) {
        stored = await this.cipherService.saveAttachmentRawWithServer(
          stored,
          file.name,
          file.data,
          target,
        );
      }
      await this.verify(copyId, target, view, files);
    } catch (e) {
      this.logService.error("[Multiwarden] Could not copy the item to the other account", e);
      return copyId == null || (await this.removeCopy(copyId, target))
        ? TransferResult.Failed
        : TransferResult.FailedWithLeftover;
    }

    if (!move) {
      return TransferResult.Copied;
    }
    try {
      // An edit made elsewhere in the meantime is not in the copy.
      const now = await this.fetchCipher(cipherId, source);
      if (now.revisionDate.getTime() !== original.revisionDate.getTime()) {
        return TransferResult.OriginalKept;
      }
      await this.cipherService.softDeleteWithServer(cipherId, source);
      return TransferResult.Moved;
    } catch (e) {
      this.logService.error("[Multiwarden] Could not move the original to the trash", e);
      return TransferResult.OriginalKept;
    }
  }

  /** The item as the server has it now, which can be newer than what this device last synced. */
  private async fetchCipher(cipherId: CipherId, userId: UserId): Promise<Cipher> {
    const response = await this.apiService.send("GET", `/ciphers/${cipherId}`, null, userId, true);
    return new Cipher(new CipherData(new CipherResponse(response)));
  }

  /**
   * Stores the item as a new personal item of `target`. Sent as a full request, because the SDK's
   * create request leaves out the password history.
   */
  private async create(view: CipherView, target: UserId): Promise<CipherId> {
    view.id = "";
    view.organizationId = undefined;
    view.folderId = undefined;
    view.collectionIds = [];
    view.attachments = [];
    view.localData = undefined;
    view.archivedDate = undefined;
    // The item key belongs to the source account.
    view.key = undefined;
    const encrypted = await this.cipherService.encrypt(view, target);
    const response = new CipherResponse(
      await this.apiService.send("POST", "/ciphers", new CipherRequest(encrypted), target, true),
    );
    await this.cipherService.upsert(new CipherData(response), target);
    return response.id as CipherId;
  }

  /** Throws unless the copy on the server has the same content and files as the original. */
  private async verify(copyId: CipherId, target: UserId, original: CipherView, files: File[]) {
    const copy = await this.cipherService.decrypt(await this.fetchCipher(copyId, target), target);
    if (!sameContent(original, copy)) {
      throw new Error("The copy differs from the original");
    }
    const remaining = await this.readFiles(copyId, copy.attachments, target);
    for (const file of files) {
      const index = remaining.findIndex(
        ({ name, data }) =>
          name === file.name &&
          data.length === file.data.length &&
          data.every((byte, i) => byte === file.data[i]),
      );
      if (index < 0) {
        throw new Error("An attachment of the copy differs from the original");
      }
      remaining.splice(index, 1);
    }
  }

  private async readFiles(
    cipherId: CipherId,
    attachments: AttachmentView[] | undefined,
    userId: UserId,
  ): Promise<File[]> {
    const files: File[] = [];
    for (const attachment of attachments ?? []) {
      if (!attachment.id || !attachment.fileName || attachment.hasDecryptionError) {
        throw new Error("An attachment can't be read");
      }
      const url = await this.downloadUrl(cipherId, attachment, userId);
      const response = await fetch(new Request(url, { cache: "no-store" }));
      if (response.status !== 200) {
        throw new Error(`Downloading an attachment failed: ${response.status}`);
      }
      files.push({
        name: attachment.fileName,
        data: await this.cipherService.getDecryptedAttachmentBuffer(
          cipherId,
          attachment,
          response,
          userId,
        ),
      });
    }
    return files;
  }

  /** As in Bitwarden's download button: servers without the endpoint put the URL on the item. */
  private async downloadUrl(
    cipherId: CipherId,
    attachment: AttachmentView,
    userId: UserId,
  ): Promise<string> {
    try {
      return await this.cipherSdkService.getAttachmentDownloadUrl(cipherId, attachment.id!, userId);
    } catch (e) {
      if (
        isCipherGetAttachmentDownloadUrlError(e) &&
        e.variant === "NotFound" &&
        attachment.url != null
      ) {
        return attachment.url;
      }
      throw e;
    }
  }

  private async removeCopy(copyId: CipherId, target: UserId): Promise<boolean> {
    try {
      await this.cipherService.deleteWithServer(copyId, target);
      return true;
    } catch (e) {
      this.logService.error("[Multiwarden] Could not remove the incomplete copy", e);
      return false;
    }
  }
}
