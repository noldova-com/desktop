/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { FailureCode, QualifiedName, SecretAction, SecretAnswered, SecretCommand, SecretFailureKind, SecretFailures, SecretReference,
  SecretValue } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../../src/exceptions/method-failure.exception.js";
import { CaughtFailure } from "../../../src/models/caught-failure.js";
import { EventChannel } from "../../../src/models/event-channel.js";
import { RequestContext } from "../../../src/models/request-context.js";
import { DataDirectory } from "../../../src/services/data-directory/data-directory.js";
import { ShellDatabase } from "../../../src/services/database/shell-database.js";
import { ShellMigrations } from "../../../src/services/database/shell-migrations.js";
import { OwnershipLock } from "../../../src/services/ownership/ownership-lock.js";
import { MachineSecretBackend } from "../../../src/services/secrets/machine-secret-backend.js";
import { RemoveSecretMethod } from "../../../src/services/secrets/remove-secret-method.js";
import { SaveSecretMethod } from "../../../src/services/secrets/save-secret-method.js";
import { SecretAnsweredMethod } from "../../../src/services/secrets/secret-answered-method.js";
import { SecretTable } from "../../../src/services/secrets/secret-table.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { ShellDatabaseFixture } from "../../fixtures/shell-database.fixture.js";

@TestClass
export class SecretAnsweredMethodTests {
  private static readonly MAIN: number = 7;

  @TestMethod
  public async givesTheAnswerToTheCallItAnswersOnlyFromTheConnectionThatWasAskedAndAnswersNull(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(folder.path));
    using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);
    const published: JsonValue[] = [];
    const backend = SecretAnsweredMethodTests.createBackend(database, published);
    const method = new SecretAnsweredMethod(backend);
    let isSettled = false;

    const status = backend.isSetAsync(QualifiedName.parse("vault.token")).finally(() => {
      isSettled = true;
    });
    const ignored = await method.handleAsync(SecretAnsweredMethodTests.context(SecretAnsweredMethodTests.MAIN + 1, new SecretAnswered(1, "device-1")));
    const isSettledByAnother = isSettled;
    const answer = await method.handleAsync(SecretAnsweredMethodTests.context(SecretAnsweredMethodTests.MAIN, new SecretAnswered(1, "device-1")));

    Assert.areEqual("[{\"call\":1,\"action\":\"Device\"}]", JSON.stringify(published));
    Assert.isNull(ignored);
    Assert.isFalse(isSettledByAnother);
    Assert.isNull(answer);
    Assert.isFalse(await status);
  }

  @TestMethod
  public async turnsAFailedAnswerIntoTheCallsFailure(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(folder.path));
    using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);
    const backend = SecretAnsweredMethodTests.createBackend(database, []);
    const method = new SecretAnsweredMethod(backend);

    const status = backend.isSetAsync(QualifiedName.parse("vault.token"));
    const failed = Assert.throwsAsync(() => status, MethodFailureException);
    await method.handleAsync(SecretAnsweredMethodTests.context(SecretAnsweredMethodTests.MAIN, new SecretAnswered(1, null, SecretFailureKind.NoDevice)));
    const failure = await failed;

    Assert.areEqual(FailureCode.Unavailable, failure.failure.code);
  }

  @TestMethod
  public async refusesAPayloadThatIsNoAnswer(): Promise<void> {
    const method = new SecretAnsweredMethod(new MachineSecretBackend());

    await Assert.throwsAsync(() => method.handleAsync(new RequestContext("main", { call: 1 }, new AbortController().signal, SecretAnsweredMethodTests.MAIN)), Error);
  }

  @TestMethod
  public async givesUpOnADeviceAskTheAppDoesNotAnswerInTimeAndAsksAgainNextTime(): Promise<void> {
    const published: JsonValue[] = [];
    const backend = new MachineSecretBackend(new EventChannel(t => published.push(t), () => undefined), 10);
    backend.check(SecretAnsweredMethodTests.MAIN);

    const lapsed = await backend.readDeviceAsync().then(() => null, (error: unknown) => CaughtFailure.expect(error, MethodFailureException).failure);
    const again = backend.readDeviceAsync();
    backend.answer(SecretAnsweredMethodTests.MAIN, new SecretAnswered(2, "device-1"));

    Assert.areEqual(JSON.stringify([FailureCode.Unavailable, "Noldova Desktop Sample did not say in time which device it runs on, so this machine's secret store was not used."]),
      JSON.stringify([lapsed?.code, lapsed?.message]));
    Assert.areEqual(JSON.stringify(["device-1", [{ call: 1, action: "Device" }, { call: 2, action: "Device" }]]), JSON.stringify([await again, published]));
  }

  @TestMethod
  @TestData("darwin", "Nothing was saved. Noldova Desktop Sample keeps keys and sign-ins in your Mac's Keychain, and the Keychain doesn't answer. Unlock it, restart Noldova Desktop Sample, then try again.")
  @TestData("linux", "Nothing was saved. Noldova Desktop Sample keeps keys and sign-ins in your system's keyring, and the keyring doesn't answer. Unlock it or set one up, restart Noldova Desktop Sample, then try again.")
  @TestData("win32", "Nothing was saved. Windows couldn't protect it. Restart your computer, then try again.")
  public async saysWhatWasNotSavedAndWhatHelpsOnEachSystem(platform: string, message: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(folder.path));
    using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);
    const channel = new EventChannel(t => {
      const command = SecretCommand.fromJson(t);
      backend.answer(SecretAnsweredMethodTests.MAIN, command.action === SecretAction.Device ? new SecretAnswered(command.call, "device-1")
        : new SecretAnswered(command.call, null, SecretFailureKind.Unprotected));
    }, () => undefined);
    const backend: MachineSecretBackend = new MachineSecretBackend(channel, undefined, platform);
    backend.open(new SecretTable(database, process.stderr));
    backend.check(SecretAnsweredMethodTests.MAIN);

    const failure = await Assert.throwsAsync(() => backend.saveAsync(QualifiedName.parse("vault.token"), "s3cret"), MethodFailureException);

    Assert.areEqual(message, failure.failure.message);
  }

  @TestMethod
  public async writesOnlyTheNewestOfTheSavesThatWaitedForTheKeyringAndEndsTheEarlierOnesWithIt(): Promise<void> {
    await using shell = await ShellDatabaseFixture.createAsync();
    const asked: SecretCommand[] = [];
    const table = new SecretTable(shell.database, shell.diagnostics);
    const name = QualifiedName.parse("vault.token");
    await table.saveAsync("device-1", name, "a2VwdA==");
    const backend = new MachineSecretBackend(new EventChannel(t => asked.push(SecretCommand.fromJson(t)), () => undefined));
    backend.open(table);
    backend.check(SecretAnsweredMethodTests.MAIN);
    const ended: string[] = [];

    const saveAsync = (value: string): Promise<number> => backend.saveAsync(name, value).then(() => ended.push(value));
    const first = saveAsync("first");
    while (asked.length < 1)
      await setImmediate();
    backend.answer(SecretAnsweredMethodTests.MAIN, new SecretAnswered(1, "device-1"));
    while (asked.length < 2)
      await setImmediate();
    const later = ["second", "third"].map(t => saveAsync(t));
    backend.answer(SecretAnsweredMethodTests.MAIN, new SecretAnswered(2, "Zmlyc3Q="));
    while (asked.length < 3)
      await setImmediate();
    const between = [table.read("device-1", name), ended.length].join(",");
    backend.answer(SecretAnsweredMethodTests.MAIN, new SecretAnswered(3, "dGhpcmQ="));
    await Promise.all([first, ...later]);

    Assert.areEqual("Device null,Encrypt first,Encrypt third", asked.map(t => `${t.action} ${String(t.value)}`).join(","));
    Assert.areEqual("a2VwdA==,0", between);
    Assert.areEqual("dGhpcmQ=", table.read("device-1", name));
  }

  @TestMethod
  public async failsEverySaveThatWaitedAndKeepsWhatWasSavedWhenTheAppGoesBeforeTheKeyringAnswers(): Promise<void> {
    await using shell = await ShellDatabaseFixture.createAsync();
    const asked: SecretCommand[] = [];
    const table = new SecretTable(shell.database, shell.diagnostics);
    const name = QualifiedName.parse("vault.token");
    await table.saveAsync("device-1", name, "a2VwdA==");
    const backend = new MachineSecretBackend(new EventChannel(t => asked.push(SecretCommand.fromJson(t)), () => undefined));
    backend.open(table);
    backend.check(SecretAnsweredMethodTests.MAIN);

    const calls = [backend.saveAsync(name, "first"), backend.saveAsync(name, "second"), backend.readAsync(name)]
      .map(t => Assert.throwsAsync(() => t, MethodFailureException));
    backend.answer(SecretAnsweredMethodTests.MAIN, new SecretAnswered(1, "device-1"));
    while (asked.length < 3)
      await setImmediate();
    backend.check(null);
    const failures = await Promise.all(calls);

    Assert.areEqual("NotConnected,NotConnected,NotConnected", failures.map(t => SecretFailures.reasonOf(t.failure)).join(","));
    Assert.areEqual("a2VwdA==", table.read("device-1", name));
  }

  @TestMethod
  public async neverDoesASaveOrARemoveWhoseRequestEndedWhileItWaitedForTheKeyring(): Promise<void> {
    await using shell = await ShellDatabaseFixture.createAsync();
    const asked: SecretCommand[] = [];
    const table = new SecretTable(shell.database, shell.diagnostics);
    const name = QualifiedName.parse("vault.token");
    await table.saveAsync("device-1", name, "a2VwdA==");
    const backend = SecretAnsweredMethodTests.createAskedBackend(table, asked);
    const request = new AbortController();

    const save = new SaveSecretMethod(backend).handleAsync(new RequestContext("cli", new SecretValue(name, "late").toJson(), request.signal, 1));
    await SecretAnsweredMethodTests.answerAskedAsync(backend, asked, 1, "device-1");
    await SecretAnsweredMethodTests.askedAsync(asked, 2);
    const remove = new RemoveSecretMethod(backend).handleAsync(new RequestContext("cli", new SecretReference(name).toJson(), request.signal, 1));
    const failures = [save, remove].map(t => Assert.throwsAsync(() => t, MethodFailureException));
    request.abort();
    await SecretAnsweredMethodTests.answerAskedAsync(backend, asked, 2, "bGF0ZQ==");

    Assert.areEqual("Cancelled,Cancelled", (await Promise.all(failures)).map(t => t.failure.code).join(","));
    Assert.areEqual("a2VwdA==", table.read("device-1", name));
    Assert.areEqual(2, asked.length);
  }

  @TestMethod
  public async writesTheEarlierSaveWhenTheNewerOnesThatWaitedWereCancelled(): Promise<void> {
    await using shell = await ShellDatabaseFixture.createAsync();
    const asked: SecretCommand[] = [];
    const table = new SecretTable(shell.database, shell.diagnostics);
    const name = QualifiedName.parse("vault.token");
    const backend = SecretAnsweredMethodTests.createAskedBackend(table, asked);
    const request = new AbortController();

    const first = backend.saveAsync(name, "first");
    const second = Assert.throwsAsync(() => backend.saveAsync(name, "second", request.signal), MethodFailureException);
    const third = Assert.throwsAsync(() => backend.removeAsync(name, request.signal), MethodFailureException);
    request.abort();
    await SecretAnsweredMethodTests.answerAskedAsync(backend, asked, 1, "device-1");
    await SecretAnsweredMethodTests.answerAskedAsync(backend, asked, 2, "Zmlyc3Q=");
    await Promise.all([first, second, third]);

    Assert.areEqual("Zmlyc3Q=", table.read("device-1", name));
    Assert.areEqual("Device null,Encrypt first", asked.map(t => `${t.action} ${String(t.value)}`).join(","));
  }

  @TestMethod
  public async failsAnEarlierSaveThatSteppedBackForANewerOneWhoseRequestEndsBeforeItIsWritten(): Promise<void> {
    await using shell = await ShellDatabaseFixture.createAsync();
    const asked: SecretCommand[] = [];
    const table = new SecretTable(shell.database, shell.diagnostics);
    const name = QualifiedName.parse("vault.token");
    await table.saveAsync("device-1", name, "a2VwdA==");
    const backend = SecretAnsweredMethodTests.createAskedBackend(table, asked);
    const request = new AbortController();

    const first = Assert.throwsAsync(() => backend.saveAsync(name, "first"), MethodFailureException);
    await SecretAnsweredMethodTests.answerAskedAsync(backend, asked, 1, "device-1");
    await SecretAnsweredMethodTests.askedAsync(asked, 2);
    const second = Assert.throwsAsync(() => backend.saveAsync(name, "second", request.signal), MethodFailureException);
    await SecretAnsweredMethodTests.answerAskedAsync(backend, asked, 2, "Zmlyc3Q=");
    await SecretAnsweredMethodTests.askedAsync(asked, 3);
    request.abort();
    await SecretAnsweredMethodTests.answerAskedAsync(backend, asked, 3, "c2Vjb25k");

    Assert.areEqual("Cancelled,Cancelled", (await Promise.all([first, second])).map(t => t.failure.code).join(","));
    Assert.areEqual("Device null,Encrypt first,Encrypt second", asked.map(t => `${t.action} ${String(t.value)}`).join(","));
    Assert.areEqual("a2VwdA==", table.read("device-1", name));
  }

  private static async askedAsync(asked: readonly SecretCommand[], call: number): Promise<void> {
    while (asked.length < call)
      await setImmediate();
  }

  private static async answerAskedAsync(backend: MachineSecretBackend, asked: readonly SecretCommand[], call: number, value: string): Promise<void> {
    await SecretAnsweredMethodTests.askedAsync(asked, call);
    backend.answer(SecretAnsweredMethodTests.MAIN, new SecretAnswered(call, value));
  }

  private static createAskedBackend(table: SecretTable, asked: SecretCommand[]): MachineSecretBackend {
    const backend = new MachineSecretBackend(new EventChannel(t => asked.push(SecretCommand.fromJson(t)), () => undefined));
    backend.open(table);
    backend.check(SecretAnsweredMethodTests.MAIN);
    return backend;
  }

  private static createBackend(database: ShellDatabase, published: JsonValue[]): MachineSecretBackend {
    const backend = new MachineSecretBackend(new EventChannel(t => published.push(t), () => undefined));
    backend.open(new SecretTable(database, process.stderr));
    backend.check(SecretAnsweredMethodTests.MAIN);
    return backend;
  }

  private static context(connection: number, answered: SecretAnswered): RequestContext {
    return new RequestContext("main", answered.toJson(), new AbortController().signal, connection);
  }
}
