import { TestBed } from "@angular/core/testing";
import { mock, MockProxy } from "jest-mock-extended";
import { BehaviorSubject, firstValueFrom, Subject, takeUntil } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { UserId } from "@bitwarden/common/types/guid";
import { CipherRiskService } from "@bitwarden/common/vault/abstractions/cipher-risk.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherType } from "@bitwarden/common/vault/enums/cipher-type";
import { AttachmentView } from "@bitwarden/common/vault/models/view/attachment.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { LoginUriView } from "@bitwarden/common/vault/models/view/login-uri.view";

import { MultiwardenCombinedService } from "../multiwarden-combined.service";

import { MultiwardenHealthService, MultiwardenHealthState } from "./multiwarden-health.service";

const alice = "alice" as UserId;
const bob = "bob" as UserId;
const locked = "locked" as UserId;
const newId = "11111111-1111-4111-8111-111111111111";
const oldId = "22222222-2222-4222-8222-222222222222";

function login(id: string, site: string, password: string, revised = "2026-01-01"): CipherView {
  const cipher = new CipherView();
  cipher.id = id;
  cipher.name = id;
  cipher.type = CipherType.Login;
  cipher.edit = true;
  cipher.login.username = "me";
  cipher.login.password = password;
  const uri = new LoginUriView();
  uri.uri = `https://${site}`;
  cipher.login.uris = [uri];
  cipher.revisionDate = new Date(revised);
  return cipher;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 400));

describe("MultiwardenHealthService", () => {
  let service: MultiwardenHealthService;
  let cipherService: MockProxy<CipherService>;
  let riskService: MockProxy<CipherRiskService>;
  let vaults: Record<string, BehaviorSubject<CipherView[] | null>>;
  let accounts$: BehaviorSubject<unknown[]>;
  let exposed: Set<string>;
  let failing: boolean;
  let done: Subject<void>;
  let states: MultiwardenHealthState[];
  /** What the server has, when it is newer than the vault here. */
  let onServer: Map<string, CipherView>;

  beforeEach(() => {
    done = new Subject();
    states = [];
    exposed = new Set();
    failing = false;
    vaults = {
      [alice]: new BehaviorSubject<CipherView[] | null>([]),
      [bob]: new BehaviorSubject<CipherView[] | null>([]),
    };
    accounts$ = new BehaviorSubject<unknown[]>([
      { userId: alice, unlocked: true, active: true },
      { userId: bob, unlocked: true, active: false },
      { userId: locked, unlocked: false, active: false },
    ]);
    cipherService = mock<CipherService>();
    cipherService.cipherViews$.mockImplementation((userId) => vaults[userId] as never);
    onServer = new Map();
    const apiService = mock<ApiService>();
    apiService.send.mockImplementation(async (_method, path) => ({
      id: path.split("/").pop(),
      creationDate: "2026-01-01T00:00:00Z",
      revisionDate: "2026-01-01T00:00:00Z",
    }));
    cipherService.decrypt.mockImplementation(
      async (cipher, userId) =>
        onServer.get(cipher.id) ?? vaults[userId].value!.find((view) => view.id === cipher.id)!,
    );
    riskService = mock<CipherRiskService>();
    riskService.computeRiskForCiphers.mockImplementation(async (ciphers) =>
      ciphers.map(
        (cipher) =>
          ({
            id: cipher.id,
            password_strength: 4,
            exposed_result: failing
              ? { type: "Error", value: "offline" }
              : exposed.has(cipher.login.password!)
                ? { type: "Found", value: 7 }
                : { type: "NotChecked" },
          }) as never,
      ),
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: apiService },
        { provide: MultiwardenCombinedService, useValue: { accounts$ } },
        { provide: CipherService, useValue: cipherService },
        { provide: CipherRiskService, useValue: riskService },
        { provide: LogService, useValue: mock<LogService>() },
      ],
    });
    service = TestBed.inject(MultiwardenHealthService);
  });

  afterEach(() => done.next());

  const watch = () =>
    service.passwords$.pipe(takeUntil(done)).subscribe((state) => states.push(state));
  const latest = () => states[states.length - 1];

  it("covers every unlocked account and finds a password used in two of them", async () => {
    vaults[alice].next([login("a", "one.com", "same"), login("x", "leak.com", "leaked")]);
    vaults[bob].next([login("b", "two.com", "same")]);
    exposed.add("leaked");

    watch();
    await settle();

    expect(latest().status).toBe("ready");
    expect(latest().report?.totalCount).toBe(3);
    expect(latest().report?.categories.reused.map((l) => l.userId)).toEqual([alice, bob]);
    expect(latest().report?.categories.exposed.map((l) => l.cipher.id)).toEqual(["x"]);
  });

  it("waits until every vault is decrypted", async () => {
    vaults[bob].next(null);
    watch();
    await settle();
    expect(latest()).toEqual({ status: "scanning", report: null });
  });

  it("looks up only the logins that changed, and keeps showing the last report meanwhile", async () => {
    vaults[alice].next([login("a", "one.com", "p1"), login("b", "two.com", "p2")]);
    watch();
    await settle();
    riskService.computeRiskForCiphers.mockClear();
    states.length = 0;

    vaults[alice].next([login("a", "one.com", "p1"), login("b", "two.com", "p3", "2026-02-02")]);
    await settle();

    expect(riskService.computeRiskForCiphers).toHaveBeenCalledTimes(1);
    expect(riskService.computeRiskForCiphers.mock.calls[0][0].map((c) => c.id)).toEqual(["b"]);
    expect(states.every((state) => state.report != null)).toBe(true);
    expect(latest().status).toBe("ready");
  });

  it("does not start over when another account becomes active", async () => {
    watch();
    await settle();
    cipherService.cipherViews$.mockClear();
    accounts$.next([
      { userId: alice, unlocked: true, active: false },
      { userId: bob, unlocked: true, active: true },
    ]);
    await settle();
    expect(cipherService.cipherViews$).not.toHaveBeenCalled();
  });

  it("reports a failed lookup and can try again", async () => {
    vaults[alice].next([login("a", "one.com", "p1")]);
    failing = true;
    watch();
    await settle();
    expect(latest().status).toBe("error");

    failing = false;
    service.retry();
    await settle();
    expect(latest()).toMatchObject({ status: "ready", report: { totalCount: 1 } });
  });

  it("merges in the copies' own account: websites first, then the trash", async () => {
    vaults[bob].next([
      login(newId, "one.com", "p", "2026-01-01"),
      login(oldId, "one.com/login", "p", "2024-01-01"),
    ]);
    const { ready } = await firstValueFrom(service.duplicates$);

    await service.merge(ready.map((entry) => entry.plan));

    const [saved, userId] = cipherService.updateWithServer.mock.calls[0];
    expect(saved.id).toBe(newId);
    expect(saved.login.uris.map((uri) => uri.uri)).toEqual([
      "https://one.com",
      "https://one.com/login",
    ]);
    expect(userId).toBe(bob);
    expect(cipherService.softDeleteManyWithServer).toHaveBeenCalledWith([oldId], bob);
  });

  it.each<[string, (cipher: CipherView) => void]>([
    ["password", (cipher) => (cipher.login.password = "changed")],
    ["notes", (cipher) => (cipher.notes = "new note")],
    ["trash", (cipher) => (cipher.deletedDate = new Date())],
    [
      "attachments",
      (cipher) => (cipher.attachments = [Object.assign(new AttachmentView(), { id: "file" })]),
    ],
  ])("merges nothing when a copy's %s changed on another device", async (_, change) => {
    vaults[alice].next([
      login(newId, "one.com", "p", "2026-01-01"),
      login(oldId, "one.com", "p", "2024-01-01"),
    ]);
    const { ready } = await firstValueFrom(service.duplicates$);
    const changed = login(oldId, "one.com", "p", "2026-02-02");
    change(changed);
    onServer.set(oldId, changed);

    await expect(service.merge(ready.map((entry) => entry.plan))).rejects.toThrow("changed");

    expect(cipherService.updateWithServer).not.toHaveBeenCalled();
    expect(cipherService.softDeleteManyWithServer).not.toHaveBeenCalled();
    expect(cipherService.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: oldId }),
      alice,
    );
  });

  it("trashes nothing when saving the kept copy fails", async () => {
    vaults[alice].next([login(newId, "one.com", "p"), login(oldId, "one.com", "p")]);
    const { ready } = await firstValueFrom(service.duplicates$);
    cipherService.updateWithServer.mockRejectedValue(new Error("offline"));

    await expect(service.merge(ready.map((entry) => entry.plan))).rejects.toThrow("offline");

    expect(cipherService.softDeleteManyWithServer).not.toHaveBeenCalled();
  });
});
