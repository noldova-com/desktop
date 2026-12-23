/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FailureCode, QualifiedName } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../../src/exceptions/method-failure.exception.js";
import { SecretTable } from "../../../src/services/secrets/secret-table.js";
import { HeldWriterFixture } from "../../fixtures/held-writer.fixture.js";
import { ShellDatabaseFixture } from "../../fixtures/shell-database.fixture.js";

@TestClass
export class SecretTableTests {
  private static readonly TOKEN: QualifiedName = QualifiedName.parse("vault.token");

  @TestMethod
  public async savesReplacesReadsAndRemovesACiphertextForItsDevice(): Promise<void> {
    await using shell = await ShellDatabaseFixture.createAsync();
    const table = new SecretTable(shell.database, shell.diagnostics);

    const before = table.read("device-1", SecretTableTests.TOKEN);
    await table.saveAsync("device-1", SecretTableTests.TOKEN, "c2VhbGVkLTE=");
    const saved = table.read("device-1", SecretTableTests.TOKEN);
    await table.saveAsync("device-1", SecretTableTests.TOKEN, "c2VhbGVkLTI=");
    const replaced = table.read("device-1", SecretTableTests.TOKEN);
    await table.removeAsync("device-1", SecretTableTests.TOKEN);
    const removed = table.read("device-1", SecretTableTests.TOKEN);

    Assert.isNull(before);
    Assert.areEqual("c2VhbGVkLTE=", saved);
    Assert.areEqual("c2VhbGVkLTI=", replaced);
    Assert.isNull(removed);
  }

  @TestMethod
  public async keepsEachDeviceAndEachModulesSecretsApart(): Promise<void> {
    await using shell = await ShellDatabaseFixture.createAsync();
    const table = new SecretTable(shell.database, shell.diagnostics);
    const other = QualifiedName.parse("clock.token");
    await table.saveAsync("device-1", SecretTableTests.TOKEN, "Zmlyc3Q=");
    await table.saveAsync("device-2", SecretTableTests.TOKEN, "c2Vjb25k");

    await table.removeAsync("device-2", SecretTableTests.TOKEN);

    Assert.areEqual("Zmlyc3Q=", table.read("device-1", SecretTableTests.TOKEN));
    Assert.isNull(table.read("device-2", SecretTableTests.TOKEN));
    Assert.isNull(table.read("device-1", other));
  }

  @TestMethod
  public async readsTheOldValueUntilTheNewOneOrTheRemovalIsOnTheDisk(): Promise<void> {
    using held = new HeldWriterFixture();
    await using shell = await ShellDatabaseFixture.createAsync();
    const table = new SecretTable(shell.database, shell.diagnostics);
    await table.saveAsync("device-1", SecretTableTests.TOKEN, "b2xk");
    held.hold();

    const saving = table.saveAsync("device-1", SecretTableTests.TOKEN, "bmV3");
    const isHeld = await held.waitUntilHeldAsync();
    const during = table.read("device-1", SecretTableTests.TOKEN);
    held.release();
    await saving;
    const saved = table.read("device-1", SecretTableTests.TOKEN);
    held.hold();
    const removing = table.removeAsync("device-1", SecretTableTests.TOKEN);
    const isHeldAgain = await held.waitUntilHeldAsync();
    const duringRemoval = table.read("device-1", SecretTableTests.TOKEN);
    held.release();
    await removing;

    Assert.isTrue(isHeld && isHeldAgain);
    Assert.areEqual("b2xk,bmV3,bmV3,null", [during, saved, duringRemoval, table.read("device-1", SecretTableTests.TOKEN)].map(t => String(t)).join(","));
    Assert.areEqual(2, held.synchronous);
  }

  @TestMethod
  public async failsAndKeepsTheSavedValueWhenTheNewOneOrTheRemovalCantBeSaved(): Promise<void> {
    using held = new HeldWriterFixture();
    await using shell = await ShellDatabaseFixture.createAsync();
    const table = new SecretTable(shell.database, shell.diagnostics);
    await table.saveAsync("device-1", SecretTableTests.TOKEN, "b2xk");
    held.fail(2);

    const failures = [
      await Assert.throwsAsync(() => table.saveAsync("device-1", SecretTableTests.TOKEN, "bmV3"), MethodFailureException),
      await Assert.throwsAsync(() => table.removeAsync("device-1", SecretTableTests.TOKEN), MethodFailureException)
    ];

    Assert.isTrue(failures.every(t => t.failure.code === FailureCode.Internal && t.message.includes("vault.token") && t.message.includes(HeldWriterFixture.REASON)
      && !t.message.includes("bmV3")), failures.map(t => t.message).join("\n"));
    Assert.areEqual("b2xk", table.read("device-1", SecretTableTests.TOKEN));
    Assert.areEqual("b2xk", new SecretTable(shell.database, shell.diagnostics).read("device-1", SecretTableTests.TOKEN));
  }
}
