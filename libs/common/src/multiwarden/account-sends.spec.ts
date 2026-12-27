import { mock } from "jest-mock-extended";
import { firstValueFrom } from "rxjs";

import { FakeStateProvider, mockAccountServiceWith } from "../../spec";
import { SendData } from "../tools/send/models/data/send.data";
import { SendView } from "../tools/send/models/view/send.view";
import { SEND_USER_ENCRYPTED } from "../tools/send/services/key-definitions";
import { SendDecryptionService } from "../tools/send/services/send-decryption.service";
import { UserId } from "../types/guid";

import { accountSends$ } from "./account-sends";

const active = "00000000-0000-0000-0000-00000000000a" as UserId;
const other = "00000000-0000-0000-0000-00000000000b" as UserId;

describe("accountSends$", () => {
  it("reads and decrypts the Sends of the given account, not the active one", async () => {
    const stateProvider = new FakeStateProvider(mockAccountServiceWith(active));
    const send = (id: string) => ({ [id]: { id, type: 0, text: {} } as SendData });
    stateProvider.singleUser.getFake(active, SEND_USER_ENCRYPTED).nextState(send("a1"));
    stateProvider.singleUser.getFake(other, SEND_USER_ENCRYPTED).nextState(send("b1"));
    const decryption = mock<SendDecryptionService>();
    decryption.decryptSends.mockImplementation(async (sends) =>
      sends.map(({ id }) => ({ id }) as SendView),
    );

    const sends = await firstValueFrom(accountSends$(stateProvider, decryption, other));

    expect(sends.map((s) => s.id)).toEqual(["b1"]);
    expect(decryption.decryptSends).toHaveBeenCalledWith(expect.anything(), other);
  });
});
