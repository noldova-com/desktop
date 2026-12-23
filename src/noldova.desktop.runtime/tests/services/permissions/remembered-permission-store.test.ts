/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ChangesNotSavedException, PermissionDecision, type RememberedPermission, RememberedPermissionStore, ShellSaveKind } from "@noldova/desktop.runtime";

import { HeldWriterFixture } from "../../fixtures/held-writer.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class RememberedPermissionStoreTests {
  private static readonly QUESTION: readonly [string, string, string, string] = ["notes", "notes.deleteItem", "item-1", "conversation-1"];
  private static readonly WAIT_LIMIT_MILLISECONDS: number = 30_000;
  private static readonly LONG_PAUSE_MILLISECONDS: number = 600_000;

  @TestMethod
  public async findsAnAnswerOnlyByTheSameModuleActionSubjectAndScope(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const store = RememberedPermissionStoreTests.create(settings);
    await store.remember("notes", "notes.deleteItem", "item-1", "conversation-1", PermissionDecision.AllowedAlways);
    await store.remember("notes", "notes.deleteItem", null, "conversation-1", PermissionDecision.DeniedAlways);

    const found = [
      store.find("notes", "notes.deleteItem", "item-1", "conversation-1"),
      store.find("notes", "notes.deleteItem", null, "conversation-1"),
      store.find("tasks", "notes.deleteItem", "item-1", "conversation-1"),
      store.find("notes", "notes.archiveItem", "item-1", "conversation-1"),
      store.find("notes", "notes.deleteItem", "item-2", "conversation-1"),
      store.find("notes", "notes.deleteItem", "item-1", "conversation-2"),
      store.find("notes", "notes.deleteItem", String.empty, "conversation-1")
    ];

    Assert.areEqual(`${PermissionDecision.AllowedAlways},${PermissionDecision.DeniedAlways},null,null,null,null,null`, found.map(t => String(t)).join(","));
  }

  @TestMethod
  public replacesTheAnswerForTheSameFourAndListsAnswersInTheOrderTheyWereKept(): Promise<void> {
    return RememberedPermissionStoreTests.withStoreAsync(async (store, settings) => {
      await store.remember("notes", "notes.deleteItem", null, "conversation-1", PermissionDecision.AllowedAlways);
      await store.remember("notes", "notes.archiveItem", "item-1", "conversation-1", PermissionDecision.AllowedAlways);
      await store.remember("notes", "notes.deleteItem", null, "conversation-1", PermissionDecision.DeniedAlways);

      const listed = store.list();

      Assert.areEqual(
        "answer-2|notes|notes.archiveItem|item-1|conversation-1|AllowedAlways|2026-10-21T12:00:02.000Z," +
          "answer-3|notes|notes.deleteItem|null|conversation-1|DeniedAlways|2026-10-21T12:00:03.000Z",
        listed.map(t => RememberedPermissionStoreTests.describe(t)).join(","));
      Assert.areEqual(2, settings.database.readAll("SELECT id FROM remembered_permissions").length);
    });
  }

  @TestMethod
  public forgetsAnAnswerByItsIdAndGivesItBack(): Promise<void> {
    return RememberedPermissionStoreTests.withStoreAsync(async store => {
      await store.remember("notes", "notes.deleteItem", "item-1", "conversation-1", PermissionDecision.AllowedAlways);

      const forgotten = store.forget("answer-1");
      const again = store.forget("answer-1");

      Assert.isNotNull(forgotten);
      Assert.areEqual("answer-1|notes|notes.deleteItem|item-1|conversation-1|AllowedAlways|2026-10-21T12:00:01.000Z", RememberedPermissionStoreTests.describe(forgotten));
      Assert.isNull(again);
      Assert.isNull(store.find("notes", "notes.deleteItem", "item-1", "conversation-1"));
      Assert.areEqual(0, store.list().length);
    });
  }

  @TestMethod
  public letsNoAnswerItCannotReadDecideAndStillForgetsIt(): Promise<void> {
    return RememberedPermissionStoreTests.withStoreAsync(async (_store, settings) => {
      settings.database.run(
        "INSERT INTO remembered_permissions (id, module, action, subject, scope, decision, remembered) VALUES ('odd', 'notes', 'notes.deleteItem', NULL, 'conversation-1', 'AllowedOnce', 1)");
      const store = RememberedPermissionStoreTests.create(settings);

      const found = store.find("notes", "notes.deleteItem", null, "conversation-1");
      const listed = store.list();
      const forgotten = store.forget("odd");
      await store.savedAsync();

      Assert.isNull(found);
      Assert.areEqual(0, listed.length);
      Assert.isNull(forgotten);
      Assert.areEqual(0, settings.database.readAll("SELECT id FROM remembered_permissions").length);
    });
  }

  @TestMethod
  public async letsAnAllowCountOnlyOnceItIsOnTheDisk(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsFixture.createAsync();
    const store = RememberedPermissionStoreTests.create(settings);
    const question = RememberedPermissionStoreTests.QUESTION;
    held.hold();

    const saving = store.remember(...question, PermissionDecision.AllowedAlways);
    const again = store.remember(...question, PermissionDecision.AllowedAlways);
    const isHeld = await held.waitUntilHeldAsync();
    const during = [store.find(...question), store.list().length, Object.isNull(store.findSaving(...question))];
    held.release();
    const failures = await Promise.all([saving, again]);

    Assert.isTrue(isHeld);
    Assert.areEqual("null,0,false", during.map(t => String(t)).join(","));
    Assert.areEqual("null,null", failures.map(t => String(t)).join(","));
    Assert.areEqual(2, held.synchronous);
    Assert.areEqual("AllowedAlways,1,true", [store.find(...question), store.list().length, Object.isNull(store.findSaving(...question))].join(","));
  }

  @TestMethod
  public async keepsNothingOfAnAllowThatCantBeSaved(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsFixture.createAsync();
    const store = RememberedPermissionStoreTests.create(settings);
    held.fail(1);

    const failure = await store.remember(...RememberedPermissionStoreTests.QUESTION, PermissionDecision.AllowedAlways);
    await store.savedAsync();

    Assert.areEqual(HeldWriterFixture.REASON, failure);
    Assert.isNull(store.find(...RememberedPermissionStoreTests.QUESTION));
    Assert.isNull(store.findSaving(...RememberedPermissionStoreTests.QUESTION));
    Assert.areEqual(0, RememberedPermissionStoreTests.readStored(settings).length);
  }

  @TestMethod
  public async letsADenialCountAtOnceAndTriesItAgainUntilItIsSaved(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsFixture.createAsync();
    const owed: string[] = [];
    const store = RememberedPermissionStoreTests.create(settings, owed, 1);
    const question = RememberedPermissionStoreTests.QUESTION;
    await store.remember(...question, PermissionDecision.AllowedAlways);
    held.fail();

    const failure = await store.remember(...question, PermissionDecision.DeniedAlways);
    const during = [store.find(...question), store.list().length, RememberedPermissionStoreTests.readStored(settings)].join(",");
    const refused = await Assert.throwsAsync(() => store.savedAsync(), ChangesNotSavedException);
    held.recover();
    const isSaved = await WaitFixture.untilAsync(() => owed.length === 2, RememberedPermissionStoreTests.WAIT_LIMIT_MILLISECONDS, 1);

    Assert.areEqual(HeldWriterFixture.REASON, failure);
    Assert.areEqual("DeniedAlways,0,AllowedAlways", during);
    Assert.areEqual(HeldWriterFixture.REASON, refused.reason);
    Assert.isTrue(isSaved);
    Assert.areEqual("notes.deleteItem item-1,", owed.join(","));
    Assert.areEqual("DeniedAlways,1,DeniedAlways", [store.find(...question), store.list().length, RememberedPermissionStoreTests.readStored(settings)].join(","));
    Assert.areEqual(1, settings.diagnostics.text.split("\n").filter(t => t.includes(HeldWriterFixture.REASON)).length, settings.diagnostics.text);
  }

  @TestMethod
  public async triesAnOwedDenialOverAnOlderAllowALastTimeAsItEndsSoTheNextStartDenies(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsFixture.createAsync();
    const store = RememberedPermissionStoreTests.create(settings, [], RememberedPermissionStoreTests.LONG_PAUSE_MILLISECONDS);
    const question = RememberedPermissionStoreTests.QUESTION;
    await store.remember(...question, PermissionDecision.AllowedAlways);
    held.fail(1);
    await store.remember(...question, PermissionDecision.DeniedAlways);

    store.end();
    await settings.database.shellSaves.endAsync();

    Assert.areEqual(PermissionDecision.DeniedAlways, RememberedPermissionStoreTests.create(settings).find(...question));
  }

  @TestMethod
  public async givesUpAnOwedRemovalWhoseLastTryFailsToo(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsFixture.createAsync();
    const owed: string[] = [];
    const store = RememberedPermissionStoreTests.create(settings, owed, RememberedPermissionStoreTests.LONG_PAUSE_MILLISECONDS);
    const question = RememberedPermissionStoreTests.QUESTION;
    await store.remember(...question, PermissionDecision.AllowedAlways);
    held.fail();

    const revoked = store.forget("answer-1");
    store.end();
    await settings.database.shellSaves.settledAsync();

    Assert.isNotNull(revoked);
    Assert.isNull(store.find(...question));
    Assert.areEqual("notes.deleteItem item-1", owed.join(","));
    Assert.areEqual("AllowedAlways", RememberedPermissionStoreTests.readStored(settings));
  }

  @TestMethod
  public async triesAnOwedRemovalAgainOnceAnotherAnswerIsSaved(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsFixture.createAsync();
    const owed: string[] = [];
    const store = RememberedPermissionStoreTests.create(settings, owed, RememberedPermissionStoreTests.LONG_PAUSE_MILLISECONDS);
    await store.remember(...RememberedPermissionStoreTests.QUESTION, PermissionDecision.AllowedAlways);
    held.fail(1);
    store.forget("answer-1");
    await settings.database.shellSaves.settledAsync();

    await store.remember("notes", "notes.archiveItem", null, "conversation-1", PermissionDecision.AllowedAlways);
    await settings.database.shellSaves.settledAsync();

    Assert.areEqual("notes.deleteItem item-1,", owed.join(","));
    Assert.areEqual("answer-2", settings.database.readAll("SELECT id FROM remembered_permissions").map(t => String(t["id"])).join(","));
  }

  @TestMethod
  public async savesARemovalAheadOfOtherChangesAndADenialAfterTheAllowItReplaces(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsFixture.createAsync();
    const store = RememberedPermissionStoreTests.create(settings);
    const question = RememberedPermissionStoreTests.QUESTION;
    await store.remember("notes", "notes.archiveItem", null, "conversation-1", PermissionDecision.AllowedAlways);
    held.hold();

    const order: string[] = [];
    const first = settings.database.shellSaves.saveAsync([], ShellSaveKind.State);
    await held.waitUntilHeldAsync();
    const allowed = store.remember(...question, PermissionDecision.AllowedAlways).then(() => order.push("allowed"));
    const denied = store.remember(...question, PermissionDecision.DeniedAlways).then(() => order.push("denied"));
    store.forget("answer-1");
    const revoked = store.savedAsync();
    const during = store.find(...question);
    held.release();
    await Promise.all([first, allowed, denied, revoked]);

    Assert.areEqual(PermissionDecision.DeniedAlways, during);
    Assert.areEqual("allowed,denied", order.join(","));
    Assert.areEqual("DeniedAlways", RememberedPermissionStoreTests.readStored(settings));
    Assert.areEqual(PermissionDecision.DeniedAlways, store.find(...question));
  }

  @TestMethod
  public async allowsNothingWhileItsTableCantBeReadAndReadsItOnceItCan(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await RememberedPermissionStoreTests.create(settings).remember(...RememberedPermissionStoreTests.QUESTION, PermissionDecision.AllowedAlways);
    settings.database.run("ALTER TABLE remembered_permissions RENAME TO away");

    const store = RememberedPermissionStoreTests.create(settings);
    const failure = Assert.throws(() => store.find(...RememberedPermissionStoreTests.QUESTION), Error);
    settings.database.run("ALTER TABLE away RENAME TO remembered_permissions");

    Assert.areEqual("no such table: remembered_permissions", failure.message);
    Assert.isTrue(settings.diagnostics.text.includes("no such table: remembered_permissions"), settings.diagnostics.text);
    Assert.areEqual(PermissionDecision.AllowedAlways, store.find(...RememberedPermissionStoreTests.QUESTION));
  }

  private static async withStoreAsync(test: (store: RememberedPermissionStore, settings: SettingsFixture) => Promise<void>): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await test(RememberedPermissionStoreTests.create(settings), settings);
  }

  private static create(settings: SettingsFixture, owed: string[] = [], pauseMilliseconds?: number): RememberedPermissionStore {
    let count = 0;
    let seconds = 0;
    return new RememberedPermissionStore(settings.database, () => `answer-${++count}`, () => new Date(Date.UTC(2026, 9, 21, 12, 0, ++seconds)), settings.diagnostics, t => owed.push(t.map(u => `${u.action} ${String(u.subject)}`).join("+")),
      pauseMilliseconds);
  }

  private static readStored(settings: SettingsFixture): string {
    return settings.database.readAll("SELECT decision FROM remembered_permissions").map(t => String(t["decision"])).join(",");
  }

  private static describe(answer: RememberedPermission): string {
    return `${answer.id}|${answer.module}|${answer.action}|${String(answer.subject)}|${answer.scope}|${answer.decision}|${answer.remembered.toISOString()}`;
  }
}
