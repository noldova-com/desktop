/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import {
  ChangesNotSavedException, type IPermissionRequest, PermissionCenter, PermissionDecision, PermissionOption, type PermissionOutcome, PermissionsModuleOnlyException, RememberedPermissionStore,
  ToolDescriptor, ToolRegistry, ToolRisk, ToolSession
} from "@noldova/desktop.runtime";

import { HeldWriterFixture } from "../../fixtures/held-writer.fixture.js";
import { ModuleLogFixture } from "../../fixtures/module-log.fixture.js";
import { PermissionAnswererFixture } from "../../fixtures/permission-answerer.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class PermissionCenterSavesTests {
  private static readonly APP: string = "app";
  private static readonly DESCRIPTOR: ToolDescriptor = new ToolDescriptor({
    name: "notes_delete",
    description: "Deletes a note.",
    inputSchema: { type: "object" },
    risk: { default: ToolRisk.Medium, maximum: ToolRisk.Medium },
    deadline: { default: 2_000, maximum: 5_000 },
    isResumable: true
  }, ["notes_delete"]);
  private static readonly REQUEST: IPermissionRequest = {
    action: "notes.deleteItem",
    subject: "item-1",
    title: "Delete the note Plans",
    details: [],
    risk: ToolRisk.Medium,
    options: [PermissionOption.AllowOnce, PermissionOption.AllowAlways, PermissionOption.Deny, PermissionOption.DenyAlways]
  };

  @TestMethod
  public allowsAlwaysOnlyOnceThatIsOnTheDiskAndAnswersTheSameQuestionFromItWithoutAskingAgain(): Promise<void> {
    return PermissionCenterSavesTests.runAsync(PermissionDecision.AllowedAlways, async (center, answerer, held) => {
      held.hold();

      const first = PermissionCenterSavesTests.requestAsync(center);
      const isHeld = await held.waitUntilHeldAsync();
      const second = PermissionCenterSavesTests.requestAsync(center);
      const arePending = [await WaitFixture.isPendingAsync(first), await WaitFixture.isPendingAsync(second)];
      held.release();

      Assert.isTrue(isHeld);
      Assert.areEqual("true,true", arePending.join(","));
      Assert.areEqual("AllowedAlways|false,AllowedAlways|true", PermissionCenterSavesTests.describe(await Promise.all([first, second])));
      Assert.areEqual(1, answerer.questions.length);
    });
  }

  @TestMethod
  public allowsThisCallOnlyWhenAllowAlwaysCantBeSavedAndAsksThePersonForTheNext(): Promise<void> {
    return PermissionCenterSavesTests.runAsync(PermissionDecision.AllowedAlways, async (center, answerer, held) => {
      held.hold();
      held.fail(1);
      const log = new ModuleLogFixture();

      const first = PermissionCenterSavesTests.requestAsync(center, PermissionCenterSavesTests.REQUEST, new AbortController().signal, log);
      await held.waitUntilHeldAsync();
      const second = PermissionCenterSavesTests.requestAsync(center);
      const rememberedOnly = PermissionCenterSavesTests.requestAsync(center, { ...PermissionCenterSavesTests.REQUEST, isRememberedOnly: true });
      held.release();
      const outcomes = await Promise.all([first, rememberedOnly, second]);

      Assert.areEqual("AllowedOnce|false,Denied|false,AllowedAlways|false", PermissionCenterSavesTests.describe(outcomes));
      Assert.areEqual(2, answerer.questions.length);
      Assert.areEqual(`The answer for notes.deleteItem could not be remembered, so it holds for this call only: ${HeldWriterFixture.REASON}`, log.lines.join("\n"));
    });
  }

  @TestMethod
  public allowsThisCallOnlyWhileTheDiskHangsAndRemembersTheAnswerOnceItIsSaved(): Promise<void> {
    return PermissionCenterSavesTests.runAsync(PermissionDecision.AllowedAlways, async (center, answerer, held, settings) => {
      held.hold();

      const during = await PermissionCenterSavesTests.requestAsync(center);
      const isHeld = await held.waitUntilHeldAsync();
      held.release();
      await settings.database.shellSaves.settledAsync();
      const after = await PermissionCenterSavesTests.requestAsync(center);

      Assert.isTrue(isHeld);
      Assert.areEqual("AllowedOnce|false,AllowedAlways|true", PermissionCenterSavesTests.describe([during, after]));
      Assert.areEqual(1, answerer.questions.length);
    }, 1);
  }

  @TestMethod
  public withdrawsARequestWhoseCallEndsWhileAnAnswerIsBeingSaved(): Promise<void> {
    return PermissionCenterSavesTests.runAsync(PermissionDecision.AllowedAlways, async (center, answerer, held) => {
      held.hold();
      const asked = new AbortController();
      const waiting = new AbortController();

      const first = PermissionCenterSavesTests.requestAsync(center, PermissionCenterSavesTests.REQUEST, asked.signal);
      await held.waitUntilHeldAsync();
      const second = PermissionCenterSavesTests.requestAsync(center, PermissionCenterSavesTests.REQUEST, waiting.signal);
      asked.abort();
      waiting.abort();
      const outcomes = await Promise.all([first, second]);
      const isStillHeld = held.isHeld;
      held.release();

      Assert.areEqual("Withdrawn|false,Withdrawn|false", PermissionCenterSavesTests.describe(outcomes));
      Assert.isTrue(isStillHeld);
      Assert.areEqual(1, answerer.questions.length);
    });
  }

  @TestMethod
  public asksForAPersonOnlyRequestWithoutWaitingForASave(): Promise<void> {
    return PermissionCenterSavesTests.runAsync(PermissionDecision.AllowedAlways, async (center, answerer, held) => {
      held.hold();

      const first = PermissionCenterSavesTests.requestAsync(center);
      await held.waitUntilHeldAsync();
      const personal = await PermissionCenterSavesTests.requestAsync(center,
        { ...PermissionCenterSavesTests.REQUEST, requiresPerson: true, options: [PermissionOption.AllowOnce, PermissionOption.Deny] });
      const isStillHeld = held.isHeld;
      held.release();
      await first;

      Assert.isTrue(isStillHeld);
      Assert.areEqual("Denied|false", PermissionCenterSavesTests.describe([personal]));
      Assert.areEqual(2, answerer.questions.length);
    });
  }

  @TestMethod
  public deniesAndRevokesAtOnceWhileTheDiskHangsAndSaysOnceBothAreSaved(): Promise<void> {
    return PermissionCenterSavesTests.runAsync(PermissionDecision.DeniedAlways, async (center, answerer, held, settings) => {
      settings.database.run(
        "INSERT INTO remembered_permissions (id, module, action, subject, scope, decision, remembered) VALUES ('old', 'notes', 'notes.archiveItem', NULL, 'one', 'AllowedAlways', 1)");
      center.open(new RememberedPermissionStore(settings.database));
      held.hold();

      const denied = await PermissionCenterSavesTests.requestAsync(center);
      const isRevoked = center.revoke(PermissionCenterSavesTests.APP, "old");
      const again = await PermissionCenterSavesTests.requestAsync(center);
      const listed = center.listRemembered(PermissionCenterSavesTests.APP).length;
      const saved = center.savedAsync(PermissionCenterSavesTests.APP);
      const isHeld = await held.waitUntilHeldAsync();
      const isPending = await WaitFixture.isPendingAsync(saved);
      held.release();
      await saved;

      Assert.areEqual("DeniedAlways|false,DeniedAlways|true", PermissionCenterSavesTests.describe([denied, again]));
      Assert.isTrue(isRevoked && isHeld && isPending);
      Assert.areEqual(0, listed);
      Assert.areEqual(1, answerer.questions.length);
      Assert.areEqual("DeniedAlways", settings.database.readAll("SELECT decision FROM remembered_permissions").map(t => String(t["decision"])).join(","));
    });
  }

  @TestMethod
  public saysADenialThatCantBeSavedOnlyToThePermissionsModuleAndEndsAlsoWithoutAStore(): Promise<void> {
    return PermissionCenterSavesTests.runAsync(PermissionDecision.DeniedAlways, async (center, _answerer, held) => {
      new PermissionCenter(PermissionCenterSavesTests.APP).end();
      held.fail();

      const denied = await PermissionCenterSavesTests.requestAsync(center);
      const failure = await Assert.throwsAsync(() => center.savedAsync(PermissionCenterSavesTests.APP), ChangesNotSavedException);
      await Assert.throwsAsync(() => center.savedAsync("notes"), PermissionsModuleOnlyException);
      held.recover();
      center.end();
      await center.savedAsync(PermissionCenterSavesTests.APP);

      Assert.areEqual("DeniedAlways|false", PermissionCenterSavesTests.describe([denied]));
      Assert.areEqual(HeldWriterFixture.REASON, failure.reason);
      Assert.areEqual(1, center.listRemembered(PermissionCenterSavesTests.APP).length);
    });
  }

  private static async runAsync(
    decision: PermissionDecision,
    test: (center: PermissionCenter, answerer: PermissionAnswererFixture, held: HeldWriterFixture, settings: SettingsFixture) => Promise<void>,
    saveWaitMilliseconds?: number): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsFixture.createAsync();
    const center = new PermissionCenter(PermissionCenterSavesTests.APP, undefined, saveWaitMilliseconds);
    center.open(new RememberedPermissionStore(settings.database, undefined, undefined, settings.diagnostics));
    const answerer = new PermissionAnswererFixture(() => Promise.resolve(decision), true);
    center.registerAnswerer(PermissionCenterSavesTests.APP, answerer, new ModuleLogFixture());
    try {
      await test(center, answerer, held, settings);
    }
    finally {
      held.recover();
      held.release();
    }
  }

  private static requestAsync(
    center: PermissionCenter, request: IPermissionRequest = PermissionCenterSavesTests.REQUEST, signal: AbortSignal = new AbortController().signal,
    log: ModuleLogFixture = new ModuleLogFixture()): Promise<PermissionOutcome> {
    return center.requestAsync("notes", PermissionCenterSavesTests.DESCRIPTOR, log, new ToolSession("session-1", "conversation-1", {}, new ToolRegistry()), request, signal);
  }

  private static describe(outcomes: readonly PermissionOutcome[]): string {
    return outcomes.map(t => `${t.decision}|${String(t.isRemembered)}`).join(",");
  }
}
