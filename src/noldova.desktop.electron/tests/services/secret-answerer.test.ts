/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader, type JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { Event, Failure, FailureCode, Response, SecretAction, SecretCommand, ShellEvents } from "@noldova/desktop.protocol";

import { Condition } from "../fixtures/condition.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeApplicationHost } from "../fixtures/fake-application-host.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { FakeSecretStorageHost } from "../fixtures/fake-secret-storage-host.fixture.js";
import { KeyringBackendFixture } from "../fixtures/keyring-backend.fixture.js";
import { SecretKeyProfileFixture } from "../fixtures/secret-key-profile.fixture.js";
import { StartedMainProcessFixture } from "../fixtures/started-main-process.fixture.js";
import { ProtectedStorage } from "../../src/services/protected-storage.js";
import { RuntimeCaller } from "../../src/services/runtime-caller.js";
import { SecretAnswerer } from "../../src/services/secret-answerer.js";
import { SecretKeyFile } from "../../src/services/secret-key-file.js";

@TestClass
export class SecretAnswererTests {
  private calls: number = 0;

  @TestMethod
  public async namesTheDeviceAndEncryptsAndDecryptsWithTheSystemsKeyring(): Promise<void> {
    const { electron, launcher, connection } = await SecretAnswererTests.startAsync();

    const device = await this.commandAsync(launcher, connection, SecretAction.Device);
    const sealed = await this.commandAsync(launcher, connection, SecretAction.Encrypt, "s3cret");
    const opened = await this.commandAsync(launcher, connection, SecretAction.Decrypt, String(sealed["value"]));

    Assert.areEqual(JSON.stringify({ call: 1, value: FakeDeviceIdentity.ID }), JSON.stringify(device));
    Assert.areEqual(Buffer.from("sealed:s3cret").toString("base64"), sealed["value"]);
    Assert.areEqual(JSON.stringify({ call: 3, value: "s3cret" }), JSON.stringify(opened));
    Assert.areEqual("s3cret", electron.safeStorage.encrypted.join(","));
  }

  @TestMethod
  public async refusesWithoutADeviceIdentityAKeyringOrACiphertextItCanDecrypt(): Promise<void> {
    const identity = new FakeDeviceIdentity();
    identity.failure = new Error("The device folder can't be read.");
    const { electron, launcher, connection } = await SecretAnswererTests.startAsync("linux", identity);

    const noDevice = await this.commandAsync(launcher, connection, SecretAction.Device);
    const undecryptable = await this.commandAsync(launcher, connection, SecretAction.Decrypt, "AAEC");
    electron.safeStorage.encryptFailure = new Error("The keychain refused.");
    const refusedEncrypt = await this.commandAsync(launcher, connection, SecretAction.Encrypt, "s3cret");
    electron.safeStorage.encryptFailure = null;
    electron.safeStorage.isAvailable = false;
    const unavailable = await this.commandAsync(launcher, connection, SecretAction.Encrypt, "s3cret");

    Assert.areEqual(JSON.stringify({ call: 1, failure: "NoDevice" }), JSON.stringify(noDevice));
    Assert.areEqual(JSON.stringify({ call: 2, failure: "Undecryptable" }), JSON.stringify(undecryptable));
    Assert.areEqual(JSON.stringify({ call: 3, failure: "Unprotected" }), JSON.stringify(refusedEncrypt));
    Assert.areEqual(JSON.stringify({ call: 4, failure: "Unprotected" }), JSON.stringify(unavailable));
    Assert.areEqual(0, electron.safeStorage.encrypted.length);
  }

  @TestMethod
  public async refusesASecretThatFailsToEncryptOnceTheKeyringHasAnswered(): Promise<void> {
    const { electron, launcher, connection } = await SecretAnswererTests.startAsync();
    electron.safeStorage.saveFailure = new Error("The keychain refused.");

    const refused = await this.commandAsync(launcher, connection, SecretAction.Encrypt, "s3cret");
    electron.safeStorage.saveFailure = null;
    const saved = await this.commandAsync(launcher, connection, SecretAction.Encrypt, "s3cret");

    Assert.areEqual(JSON.stringify({ call: 1, failure: "Unprotected" }), JSON.stringify(refused));
    Assert.areEqual(Buffer.from("sealed:s3cret").toString("base64"), saved["value"]);
  }

  @TestMethod
  public async opensASecretOnceTheKeyringAnswersAfterTheLimitAndAnswersOnlyTheRuntimeThatAsked(): Promise<void> {
    const host = new FakeSecretStorageHost();
    const keyring = Promise.withResolvers<boolean>();
    host.answer = keyring.promise;
    const storage = new ProtectedStorage(host, "linux", 1);
    const [first, second] = [new FakeRuntimeConnection(), new FakeRuntimeConnection()];
    let current = first;
    const answerer = new SecretAnswerer(storage, new SecretKeyFile(new FakeApplicationHost(true, true), "linux", () => Promise.resolve()),
      () => Promise.resolve(FakeDeviceIdentity.ID), new RuntimeCaller(() => current), () => undefined);
    const command = new SecretCommand(1, SecretAction.Decrypt, Buffer.from("sealed:s3cret").toString("base64")).toJson();

    const answered = answerer.answerAsync(command);
    const inTime = await storage.isProtectedInTimeAsync();
    const before = SecretAnswererTests.answers(first).length;
    current = second;
    keyring.resolve(true);
    await answered;

    Assert.areEqual("false,0,0", [inTime, before, SecretAnswererTests.answers(second).length].join(","));
    Assert.areEqual(JSON.stringify([{ call: 1, value: "s3cret" }]), JSON.stringify(SecretAnswererTests.answers(first)));
  }

  @TestMethod
  @TestData("linux")
  @TestData("darwin")
  @TestData("win32")
  public async opensAndClosesItsWindowAndQuitsWhileASaveAndAReadWaitForAKeyringThatNeverAnswers(platform: string): Promise<void> {
    const electron = new FakeElectron();
    electron.safeStorage.answer = Promise.withResolvers<boolean>().promise;
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    await MainProcessStartFixture.startReadyAsync(platform, launcher, electron);
    const window = MainProcessStartFixture.firstWindow(electron);
    launcher.listener?.onEvent(new Event(ShellEvents.secretCommand, new SecretCommand(1, SecretAction.Encrypt, "s3cret").toJson()));
    launcher.listener?.onEvent(new Event(ShellEvents.secretCommand, new SecretCommand(2, SecretAction.Decrypt, "AAEC").toJson()));

    await MainProcessStartFixture.showAsync(electron, platform, window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, platform, window, 1);
    await Condition.waitAsync(() => window.isGone);
    if (platform !== "linux")
      electron.app.quit();
    await Condition.waitAsync(() => electron.app.calls.includes("quit"));

    Assert.isTrue(connection.calls.includes("desktop.stop"));
    Assert.areEqual(0, SecretAnswererTests.answers(connection).length);
  }

  @TestMethod
  public async saysASecretIsSavedOnWindowsOnlyOnceItsKeyIsInTheProfile(): Promise<void> {
    await SecretKeyProfileFixture.useAsync(async profile => {
      const { electron, launcher, connection } = await SecretAnswererTests.startAsync("win32");
      electron.app.sessionData = profile.folder;

      const saving = this.commandAsync(launcher, connection, SecretAction.Encrypt, "s3cret");
      await this.commandAsync(launcher, connection, SecretAction.Decrypt, Buffer.from("sealed:other").toString("base64"));
      const before = SecretAnswererTests.answers(connection).length;
      await profile.writeAsync();
      const saved = await saving;

      Assert.areEqual(1, before);
      Assert.areEqual("s3cret", electron.safeStorage.encrypted.join(","));
      Assert.areEqual(Buffer.from("sealed:s3cret").toString("base64"), saved["value"]);
    });
  }

  @TestMethod
  public async refusesASecretWhoseKeyNeverReachesTheProfileAndLogsItWithoutTheValue(): Promise<void> {
    const app = new FakeApplicationHost(true, true);
    const connection = new FakeRuntimeConnection();
    const logged: string[] = [];
    const answerer = new SecretAnswerer(new ProtectedStorage(new FakeSecretStorageHost(), "win32"), new SecretKeyFile(app, "win32", () => Promise.resolve()),
      () => Promise.resolve(FakeDeviceIdentity.ID), new RuntimeCaller(() => connection), t => void logged.push(t));

    await answerer.answerAsync(new SecretCommand(1, SecretAction.Encrypt, "s3cret").toJson());

    Assert.areEqual(JSON.stringify([{ call: 1, failure: "Unprotected" }]), JSON.stringify(SecretAnswererTests.answers(connection)));
    Assert.areEqual("Windows' key for this app's secrets wasn't written to the profile in 30 seconds, so the secret was not saved.", logged.join("\n"));
  }

  @TestMethod
  public async refusesLinuxsFallbackTextKeyButNotTheBackendNameElsewhere(): Promise<void> {
    await SecretKeyProfileFixture.useAsync(async profile => {
      await profile.writeAsync();
      const answers: JsonValue[] = [];
      const keyrings = [new KeyringBackendFixture("linux", "basic_text"), new KeyringBackendFixture("linux", "unknown"), new KeyringBackendFixture("linux", "kwallet6"),
        new KeyringBackendFixture("win32", "unknown"), new KeyringBackendFixture("darwin", "unknown")];
      for (const keyring of keyrings) {
        const { electron, launcher, connection } = await SecretAnswererTests.startAsync(keyring.platform);
        electron.app.sessionData = profile.folder;
        electron.safeStorage.backend = keyring.backend;
        const answer = await this.commandAsync(launcher, connection, SecretAction.Encrypt, "s3cret");
        answers.push(answer["failure"] ?? "sealed");
      }

      Assert.areEqual("Unprotected,Unprotected,sealed,sealed,sealed", answers.join(","));
    });
  }

  @TestMethod
  @TestData("linux", "Unprotected,Unprotected", 0)
  @TestData("win32", "sealed,s3cret", 1)
  public async refusesTheFixedKeyLinuxFallsBackToWhenItsKeyringDoesntAnswer(platform: string, expected: string, count: number): Promise<void> {
    await SecretKeyProfileFixture.useAsync(async profile => {
      await profile.writeAsync();
      const { electron, launcher, connection } = await SecretAnswererTests.startAsync(platform);
      electron.app.sessionData = profile.folder;
      const sealed = Buffer.from("sealed:s3cret").toString("base64");
      electron.safeStorage.hasFixedKey = true;

      const saved = await this.commandAsync(launcher, connection, SecretAction.Encrypt, "s3cret");
      const read = await this.commandAsync(launcher, connection, SecretAction.Decrypt, sealed);

      Assert.areEqual(expected, [saved["failure"] ?? "sealed", read["failure"] ?? read["value"]].join(","));
      Assert.areEqual(count, electron.safeStorage.encrypted.length);
      Assert.areEqual(count, electron.safeStorage.decrypted.length);
    });
  }

  @TestMethod
  public async refusesToDecryptWithoutAKeyringOrWithLinuxsFallbackTextKeyAndDecryptsNothing(): Promise<void> {
    const { electron, launcher, connection } = await SecretAnswererTests.startAsync("linux");
    const sealed = Buffer.from("sealed:s3cret").toString("base64");

    electron.safeStorage.isAvailable = false;
    const noKeyring = await this.commandAsync(launcher, connection, SecretAction.Decrypt, sealed);
    electron.safeStorage.isAvailable = true;
    electron.safeStorage.backend = "basic_text";
    const fallback = await this.commandAsync(launcher, connection, SecretAction.Decrypt, sealed);
    const refused = electron.safeStorage.decrypted.length;
    electron.safeStorage.backend = "gnome_libsecret";
    const opened = await this.commandAsync(launcher, connection, SecretAction.Decrypt, sealed);

    Assert.areEqual(JSON.stringify({ call: 1, failure: "Unprotected" }), JSON.stringify(noKeyring));
    Assert.areEqual(JSON.stringify({ call: 2, failure: "Unprotected" }), JSON.stringify(fallback));
    Assert.areEqual(0, refused);
    Assert.areEqual(JSON.stringify({ call: 3, value: "s3cret" }), JSON.stringify(opened));
  }

  @TestMethod
  public async logsACommandThatIsNotValidWithoutItsValueAndLeavesItUnanswered(): Promise<void> {
    const { launcher, connection, process } = await SecretAnswererTests.startAsync();

    launcher.listener?.onEvent(new Event(ShellEvents.secretCommand, { call: 1, action: "Device", value: "s3cret" }));
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, "The runtime sent a secret command that is not valid, so it was not answered: ").length === 1);

    Assert.areEqual(0, SecretAnswererTests.answers(connection).length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The runtime sent a secret command that is not valid, so it was not answered: ").length);
    Assert.isFalse(process.errors.includes("s3cret"));
  }

  @TestMethod
  public async letsAWindowSaveRemoveAndCheckASecretButNeverAnswerOne(): Promise<void> {
    const platform = "linux";
    const { electron, connection } = await SecretAnswererTests.startAsync(platform);
    const event = MainProcessStartFixture.trustedEvent(platform, MainProcessStartFixture.firstWindow(electron).webContents.id);
    electron.ipcMain.send("desktop:page", event, "first");

    const saved = Response.fromJson(await electron.ipcMain.invoke("desktop:request", event, "desktop.saveSecret", { name: "notes.syncToken", value: "s3cret" }, "first"));
    const status = Response.fromJson(await electron.ipcMain.invoke("desktop:request", event, "desktop.secretStatus", { name: "notes.syncToken" }, "first"));
    const removed = Response.fromJson(await electron.ipcMain.invoke("desktop:request", event, "desktop.removeSecret", { name: "notes.syncToken" }, "first"));
    const answered = Response.fromJson(await electron.ipcMain.invoke("desktop:request", event, "desktop.secretAnswered", { call: 1, value: "s3cret" }, "first"));

    Assert.areEqual("false,true,false", [saved.hasFailed, status.payload, removed.hasFailed].join(","));
    Assert.areEqual("desktop.saveSecret,desktop.secretStatus,desktop.removeSecret",
      connection.calls.filter(t => ["desktop.saveSecret", "desktop.secretStatus", "desktop.removeSecret", "desktop.secretAnswered"].includes(t)).join(","));
    Assert.areEqual(FailureCode.Unauthorized, answered.failure?.code);
  }

  @TestMethod
  public async answersTheDeviceAskThatComesWithTheHandshakeOnAFirstStartAndOnAReconnect(): Promise<void> {
    const first = new FakeRuntimeConnection();
    const second = new FakeRuntimeConnection();
    const attaches = [Promise.withResolvers<FakeRuntimeConnection>(), Promise.withResolvers<FakeRuntimeConnection>()];
    const launcher = new FakeRuntimeLauncher(...attaches.map(t => t.promise));
    launcher.onListening = t => {
      t.onEvent(new Event(ShellEvents.secretCommand, new SecretCommand(1, SecretAction.Device, null).toJson()));
      const attach = attaches.shift();
      setImmediate(() => attach?.resolve(launcher.listeners.length === 1 ? first : second));
    };
    await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), new FakeMainProcessEnvironment("linux"));
    await Condition.waitAsync(() => SecretAnswererTests.answers(first).length === 1);

    launcher.listener?.onDisconnected(new Failure(FailureCode.FrameTooLarge, "A frame exceeds the maximum length."));
    await Condition.waitAsync(() => SecretAnswererTests.answers(second).length === 1);

    const answer = JSON.stringify({ call: 1, value: FakeDeviceIdentity.ID });
    Assert.areEqual(JSON.stringify([answer, answer, 2]),
      JSON.stringify([JSON.stringify(SecretAnswererTests.answers(first)[0]), JSON.stringify(SecretAnswererTests.answers(second)[0]), launcher.calls.length]));
  }

  private static async startAsync(platform: string = "linux", identity: FakeDeviceIdentity = new FakeDeviceIdentity()): Promise<StartedMainProcessFixture> {
    const connection = new FakeRuntimeConnection();
    for (const method of ["desktop.saveSecret", "desktop.removeSecret"])
      connection.answers.set(method, Response.success("r", null));
    connection.answers.set("desktop.secretStatus", Response.success("r", true));
    const launcher = new FakeRuntimeLauncher(connection);
    const process = new FakeMainProcessEnvironment(platform);
    const electron = await MainProcessStartFixture.startReadyAsync(platform, launcher, new FakeElectron(), identity, process);
    return new StartedMainProcessFixture(electron, launcher, connection, process);
  }

  private static answers(connection: FakeRuntimeConnection): JsonObject[] {
    return connection.calls.flatMap((t, i) => t === "desktop.secretAnswered" ? [JsonReader.fromValue(connection.payloads[i]).toJson()] : []);
  }

  private async commandAsync(launcher: FakeRuntimeLauncher, connection: FakeRuntimeConnection, action: SecretAction, value: string | null = null): Promise<JsonObject> {
    const call = ++this.calls;
    launcher.listener?.onEvent(new Event(ShellEvents.secretCommand, new SecretCommand(call, action, value).toJson()));
    await Condition.waitAsync(() => SecretAnswererTests.answers(connection).some(t => t["call"] === call));
    const answer = SecretAnswererTests.answers(connection).find(t => t["call"] === call);
    Assert.isDefined(answer);
    return answer;
  }
}
