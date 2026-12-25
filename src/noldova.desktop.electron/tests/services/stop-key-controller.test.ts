/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { CommandRun, Failure, FailureCode, Response } from "@noldova/desktop.protocol";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";
import type { FakeSystemNotification } from "../fixtures/fake-notification-host.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { TrayFixture } from "../fixtures/tray.fixture.js";

@TestClass
export class StopKeyControllerTests {
  private static readonly REFUSED_TITLE: string = "The stop key works only in the app";
  private static readonly STOPPED_TITLE: string = "Agents are stopped";
  private static readonly NOT_READ: string = "The runtime's agent control could not be read, so the stop key waits for its next change: ";

  @TestMethod
  public async takesTheStopKeyWhileAnAgentSessionIsOpenStopsAgentsWhenThePersonPressesItAndResumesFromTheTray(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.connection.answers.set("desktop.agentControl", Response.success("r", { isStopped: false, isActing: true }));
    await fixture.startAsync();
    const taken = [...fixture.electron.shortcuts.steps];

    fixture.electron.shortcuts.press("Control+Shift+.");
    await Condition.waitAsync(() => fixture.connection.calls.includes("desktop.runCommand"));
    fixture.send("agentControl", { isStopped: true, isActing: true });
    const stoppedRows = fixture.rows;
    fixture.click("Resume agents");
    await Condition.waitAsync(() => fixture.connection.calls.filter(t => t === "desktop.runCommand").length === 2);
    fixture.send("agentControl", { isStopped: true, isActing: false });
    fixture.send("agentControl", { isStopped: false, isActing: false });

    Assert.areEqual("take Control+Shift+.", taken.join(","));
    Assert.areEqual("desktop.stopAgentControl,desktop.resumeAgentControl",
      fixture.connection.payloads.filter((_t, index) => fixture.connection.calls[index] === "desktop.runCommand").map(t => CommandRun.fromJson(t).name.text).join(","));
    Assert.isTrue(stoppedRows.includes("Resume agents"), stoppedRows.join(","));
    Assert.areEqual("take Control+Shift+.,release Control+Shift+.", fixture.electron.shortcuts.steps.join(","));
    Assert.isTrue(fixture.rows.includes("Stop agents"), fixture.rows.join(","));
  }

  @TestMethod
  public async followsThePersonsBindingAtOnceAndTakesNoKeyWhenTheyRemoveIt(): Promise<void> {
    const fixture = new TrayFixture("darwin");
    await fixture.startAsync();
    const bind = (value: Readonly<Record<string, string | null>>): void => fixture.send("settingsChanged", { name: "desktop.keyBindings", value: { "notes.newNote": "Mod+Alt+N", ...value }, isSet: true });

    fixture.send("agentControl", { isStopped: false, isActing: true });
    bind({ "desktop.stopAgentControl": "Ctrl+Alt+F12" });
    bind({ "desktop.stopAgentControl": null });
    const removed = fixture.electron.shortcuts.steps.at(-1);
    bind({ "desktop.stopAgentControl": "Mod+C" });
    bind({});
    bind({ "desktop.stopAgentControl": "Mod+Alt+Backquote" });
    fixture.send("settingsChanged", { name: "desktop.keyBindings", value: {}, isSet: false });

    Assert.areEqual(
      ["take Control+Shift+.", "release Control+Shift+.", "take Control+Alt+F12", "release Control+Alt+F12", "take Control+Shift+.", "release Control+Shift+.",
        "take Command+Alt+`", "release Command+Alt+`", "take Control+Shift+."].join(","),
      fixture.electron.shortcuts.steps.join(","));
    Assert.areEqual("release Control+Alt+F12", removed);
  }

  @TestMethod
  public async tellsThePersonOnceWhenTheSystemRefusesTheKeyAndKeepsTheTraysStopWorking(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.electron.shortcuts.refused.add("Control+Shift+.");
    await fixture.startAsync();

    fixture.send("agentControl", { isStopped: false, isActing: true });
    const refusedRows = fixture.rows;
    fixture.send("agentControl", { isStopped: false, isActing: false });
    const freedRows = fixture.rows;
    fixture.send("agentControl", { isStopped: false, isActing: true });
    fixture.click("Stop agents (Ctrl+Shift+. works only in the app)");
    await Condition.waitAsync(() => fixture.connection.calls.includes("desktop.runCommand"));
    const notices = fixture.electron.notifications.created.filter(t => t.title === StopKeyControllerTests.REFUSED_TITLE);
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    fixture.electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("win32"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);
    const focused = window.calls.filter(t => t === "focus").length;
    notices[0]?.click();

    Assert.isTrue(refusedRows.includes("Stop agents (Ctrl+Shift+. works only in the app)"), refusedRows.join(","));
    Assert.isTrue(freedRows.includes("Stop agents"), freedRows.join(","));
    Assert.areEqual("take Control+Shift+.,take Control+Shift+.", fixture.electron.shortcuts.steps.join(","));
    Assert.areEqual(1, notices.length);
    Assert.areEqual(
      "The system refused Ctrl+Shift+., so it stops agents only while Noldova Desktop Sample is in front. Stop agents in its icon's menu in the notification area works at any time.",
      notices[0]?.options.body);
    Assert.areEqual("desktop.stopAgentControl", CommandRun.fromJson(fixture.connection.payloads[fixture.connection.calls.indexOf("desktop.runCommand")]).name.text);
    Assert.areEqual(focused + 1, window.calls.filter(t => t === "focus").length);
  }

  @TestMethod
  public async takesItsNoticeBackWhenItQuits(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.electron.shortcuts.refused.add("Control+Shift+.");
    await fixture.startAsync();
    fixture.send("agentControl", { isStopped: false, isActing: true });
    const [notice] = fixture.electron.notifications.created.filter(t => t.title === StopKeyControllerTests.REFUSED_TITLE);
    const isClosedBeforeQuitting = notice?.isClosed;
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    await MainProcessStartFixture.showAsync(fixture.electron, "win32", window);

    fixture.click("Quit Noldova Desktop Sample");
    await MainProcessStartFixture.answerSaveAsync(fixture.electron, "win32", window, 1);
    await Condition.waitAsync(() => fixture.electron.app.calls.includes("quit"));
    fixture.electron.app.emit("will-quit");

    Assert.areEqual(JSON.stringify([true, false, true]), JSON.stringify([notice?.isShown, isClosedBeforeQuitting, notice?.isClosed]));
  }

  @TestMethod
  public async logsAKeyTheSystemCannotTakeANoticeItCannotShowAndAStopTheRuntimeRefuses(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.electron.shortcuts.failure = new Error("The portal is not available.");
    fixture.electron.notifications.refusal = "The notification service is gone.";
    fixture.connection.answers.set("desktop.runCommand", Response.failure("r", new Failure(FailureCode.Unavailable, "The runtime is stopping.")));
    await fixture.startAsync();

    fixture.send("agentControl", { isStopped: false, isActing: true });
    fixture.click("Stop agents (Ctrl+Shift+. works only in the app)");
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(fixture.process, "The command desktop.stopAgentControl could not run").length > 0);

    Assert.areEqual(1, MainProcessStartFixture.readErrors(fixture.process, "The stop key Control+Shift+. could not be taken system-wide, so it works only in the app: Error: The portal is not available.").length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(fixture.process, "The operating system did not show the notice that the stop key works only in the app: The notification service is gone.").length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(fixture.process, "The command desktop.stopAgentControl could not run from the stop key or the tray: The runtime is stopping.").length);
  }

  @TestMethod
  public async logsAnAgentControlStateItCannotReadAndTakesNoKeyForIt(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.connection.answers.set("desktop.agentControl", Response.failure("r", new Failure(FailureCode.Unavailable, "The database is busy.")));
    await fixture.startAsync();
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(fixture.process, StopKeyControllerTests.NOT_READ).length > 0);

    fixture.send("agentControl", { isStopped: "no", isActing: true });

    Assert.areEqual(1, MainProcessStartFixture.readErrors(fixture.process, `${StopKeyControllerTests.NOT_READ}The database is busy.`).length);
    Assert.areEqual(2, MainProcessStartFixture.readErrors(fixture.process, StopKeyControllerTests.NOT_READ).length);
    Assert.areEqual(String.empty, fixture.electron.shortcuts.steps.join(","));
  }

  @TestMethod
  public async namesTheTrayOutsideWindowsAndShowsNoNoticeWhereNotificationsAreNotSupported(): Promise<void> {
    const shown = new TrayFixture("darwin");
    const hidden = new TrayFixture("darwin");
    for (const fixture of [shown, hidden])
      fixture.electron.shortcuts.refused.add("Control+Shift+.");
    hidden.electron.notifications.isSupportedNow = false;
    await shown.startAsync();
    await hidden.startAsync();

    shown.send("agentControl", { isStopped: false, isActing: true });
    hidden.send("agentControl", { isStopped: false, isActing: true });

    Assert.isTrue(shown.electron.notifications.created.find(t => t.title === StopKeyControllerTests.REFUSED_TITLE)?.options.body?.endsWith(
      "so it stops agents only while Noldova Desktop Sample is in front. Stop agents in its icon's menu in the tray works at any time.") === true);
    Assert.areEqual(0, hidden.electron.notifications.created.filter(t => t.title === StopKeyControllerTests.REFUSED_TITLE).length);
    Assert.isTrue(hidden.rows.some(t => t.startsWith("Stop agents (") && t.endsWith(" works only in the app)")), hidden.rows.join(","));
  }

  @TestMethod
  public async keepsTheDefaultKeyForABindingThatIsNoKey(): Promise<void> {
    const fixture = new TrayFixture("win32");
    await fixture.startAsync();
    fixture.send("agentControl", { isStopped: false, isActing: true });

    for (const value of [42, "Not a key", "Ctrl+Alt+F12"])
      fixture.send("settingsChanged", { name: "desktop.keyBindings", value: { "desktop.stopAgentControl": value }, isSet: true });

    Assert.areEqual("take Control+Shift+.,release Control+Shift+.,take Control+Alt+F12", fixture.electron.shortcuts.steps.join(","));
  }

  @TestMethod
  public async ignoresAnAnswerOlderThanAChangeAndGivesTheKeyBackWhenTheRuntimeGoesAway(): Promise<void> {
    const fixture = new TrayFixture("win32");
    const late = Promise.withResolvers<Response>();
    fixture.connection.deferred.set("desktop.agentControl", () => late.promise);
    await fixture.startAsync();

    fixture.send("agentControl", { isStopped: false, isActing: true });
    late.resolve(Response.success("r", { isStopped: false, isActing: false }));
    await setImmediate();
    const kept = [...fixture.electron.shortcuts.steps];
    fixture.launcher.listener?.onDisconnected(null);
    const awayRows = fixture.rows;

    Assert.areEqual("take Control+Shift+.", kept.join(","));
    Assert.isTrue(awayRows.includes("Stop agents (disabled)"), awayRows.join(","));
    Assert.areEqual("take Control+Shift+.,release Control+Shift+.", fixture.electron.shortcuts.steps.join(","));
  }

  @TestMethod
  public async givesTheKeyBackWhenTheAppQuits(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.connection.answers.set("desktop.agentControl", Response.success("r", { isStopped: false, isActing: true }));
    await fixture.startAsync();

    fixture.electron.app.emit("will-quit");

    Assert.areEqual("take Control+Shift+.,release Control+Shift+.", fixture.electron.shortcuts.steps.join(","));
  }

  @TestMethod
  @TestData("win32")
  @TestData("linux")
  @TestData("darwin")
  public async takesControlShiftPeriodByDefaultOnEveryPlatformAndKeepsThePersonsOwnBindingAlsoWhenItIsTheOldKey(platform: string): Promise<void> {
    const fixture = new TrayFixture(platform);
    await fixture.startAsync();

    fixture.send("agentControl", { isStopped: false, isActing: true });
    const byDefault = [...fixture.electron.shortcuts.held.keys()];
    fixture.send("settingsChanged", { name: "desktop.keyBindings", value: { "desktop.stopAgentControl": "Mod+Shift+Period" }, isSet: true });

    Assert.areEqual("Control+Shift+.", byDefault.join(","));
    Assert.areEqual(platform === "darwin" ? "Command+Shift+." : "Control+Shift+.", [...fixture.electron.shortcuts.held.keys()].join(","));
  }

  @TestMethod
  @TestData("win32", "Ctrl+Shift+.")
  @TestData("darwin", "\u2303\u21e7.")
  public async saysThatAgentsAreStoppedWhenTheKeyIsPressedBehindAnotherAppAndBringsTheAppForwardOnAClick(platform: string, key: string): Promise<void> {
    const fixture = await StopKeyControllerTests.startActingAsync(platform);
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    fixture.electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent(platform), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);
    window.isFocusedNow = false;

    await StopKeyControllerTests.stopByKeyAsync(fixture);
    await Condition.waitAsync(() => StopKeyControllerTests.stoppedNotices(fixture).length > 0);
    const [notice] = StopKeyControllerTests.stoppedNotices(fixture);
    const focused = window.calls.filter(t => t === "focus").length;
    notice?.click();

    Assert.areEqual(1, StopKeyControllerTests.stoppedNotices(fixture).length);
    Assert.areEqual(`${key} stops every agent. To let them go on, choose Resume in Noldova Desktop Sample.`, notice?.options.body);
    Assert.areEqual(focused + 1, window.calls.filter(t => t === "focus").length);
    Assert.areEqual(JSON.stringify([`Agents were stopped by the stop key ${key}.`]), JSON.stringify(MainProcessStartFixture.readErrors(fixture.process, "Agents were stopped")));
  }

  @TestMethod
  public async saysNothingWhenTheKeyIsPressedInTheAppWhichShowsItsBar(): Promise<void> {
    const fixture = await StopKeyControllerTests.startActingAsync("win32");
    MainProcessStartFixture.firstWindow(fixture.electron).isFocusedNow = true;

    await StopKeyControllerTests.stopByKeyAsync(fixture);
    await setImmediate();

    Assert.areEqual(0, StopKeyControllerTests.stoppedNotices(fixture).length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(fixture.process, "Agents were stopped by the stop key Ctrl+Shift+.").length);
  }

  @TestMethod
  public async saysNothingWhenTheKeyIsPressedInAPopUpOverTheApp(): Promise<void> {
    const fixture = await StopKeyControllerTests.startActingAsync("win32");
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    const popUp = new FakeMainProcessWindow({}, 91);
    window.isFocusedNow = false;
    window.children.push(popUp);
    popUp.isFocusedNow = true;

    await StopKeyControllerTests.stopByKeyAsync(fixture);
    await setImmediate();

    Assert.areEqual(0, StopKeyControllerTests.stoppedNotices(fixture).length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(fixture.process, "Agents were stopped by the stop key Ctrl+Shift+.").length);
  }

  @TestMethod
  public async saysItAgainAndTakesNoCreditWhenAgentsAreAlreadyStopped(): Promise<void> {
    const fixture = await StopKeyControllerTests.startActingAsync("win32");
    MainProcessStartFixture.firstWindow(fixture.electron).isFocusedNow = false;
    fixture.connection.answers.set("desktop.runCommand", StopKeyControllerTests.refusal());
    fixture.send("agentControl", { isStopped: true, isActing: true });

    fixture.electron.shortcuts.press("Control+Shift+.");
    await Condition.waitAsync(() => StopKeyControllerTests.stoppedNotices(fixture).length === 1);

    Assert.areEqual(1, StopKeyControllerTests.commands(fixture));
    Assert.areEqual(0, MainProcessStartFixture.readErrors(fixture.process, "The command desktop.stopAgentControl could not run").length);
    Assert.areEqual(JSON.stringify(["Agents were stopped by a command in the app."]), JSON.stringify(MainProcessStartFixture.readErrors(fixture.process, "Agents were stopped")));
  }

  @TestMethod
  public async saysNothingOfAStopThatTheRuntimeRefusedAndNamesTheNextStopsOwnSource(): Promise<void> {
    const fixture = await StopKeyControllerTests.startActingAsync("win32");
    MainProcessStartFixture.firstWindow(fixture.electron).isFocusedNow = false;
    fixture.connection.answers.set("desktop.runCommand", Response.failure("r", new Failure(FailureCode.Unavailable, "The runtime is stopping.")));

    fixture.electron.shortcuts.press("Control+Shift+.");
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(fixture.process, "The command desktop.stopAgentControl could not run").length > 0);
    await setImmediate();
    fixture.send("agentControl", { isStopped: true, isActing: true });

    Assert.areEqual(0, StopKeyControllerTests.stoppedNotices(fixture).length);
    Assert.areEqual(JSON.stringify(["Agents were stopped by a command in the app."]), JSON.stringify(MainProcessStartFixture.readErrors(fixture.process, "Agents were stopped")));
  }

  @TestMethod
  public async saysThatAgentsAreStoppedWhenAnotherStopCameFirstAndTheRuntimeRefusedThisOne(): Promise<void> {
    const fixture = await StopKeyControllerTests.startActingAsync("win32");
    MainProcessStartFixture.firstWindow(fixture.electron).isFocusedNow = false;
    const answer = Promise.withResolvers<Response>();
    fixture.connection.deferred.set("desktop.runCommand", () => answer.promise);

    fixture.electron.shortcuts.press("Control+Shift+.");
    fixture.send("agentControl", { isStopped: true, isActing: true });
    answer.resolve(StopKeyControllerTests.refusal());
    await Condition.waitAsync(() => StopKeyControllerTests.stoppedNotices(fixture).length > 0);

    Assert.areEqual(1, StopKeyControllerTests.stoppedNotices(fixture).length);
    Assert.areEqual("Agents were stopped by a command in the app.", StopKeyControllerTests.stops(fixture));
  }

  @TestMethod
  @TestData("key", "key,tray")
  @TestData("key", "tray,key")
  @TestData("tray", "key,tray")
  @TestData("tray", "tray,key")
  @TestData("app", "key")
  @TestData("app", "tray")
  @TestData("app", "key,tray")
  @TestData("app", "tray,key")
  public async namesOnlyTheStopThatRanWhenStopsOverlapInEitherOrder(winner: string, asks: string): Promise<void> {
    for (const isEventFirst of [true, false]) {
      const fixture = await StopKeyControllerTests.startActingAsync("win32");
      const senders = asks.split(",");
      const answers = senders.map(() => Promise.withResolvers<Response>());
      const left = [...answers];
      fixture.connection.deferred.set("desktop.runCommand", () => left.shift()?.promise ?? Promise.reject(new Error("No more stops were expected.")));
      for (const sender of senders)
        StopKeyControllerTests.ask(fixture, sender);
      const stopped = { isStopped: true, isActing: true };

      if (isEventFirst || winner === "app")
        fixture.send("agentControl", stopped);
      for (const [index, sender] of senders.entries()) {
        answers[index]?.resolve(sender === winner ? Response.success("r", null) : StopKeyControllerTests.refusal());
        await setImmediate();
      }
      fixture.send("agentControl", stopped);

      Assert.areEqual(StopKeyControllerTests.lineOf(winner), StopKeyControllerTests.stops(fixture));
    }
  }

  @TestMethod
  @TestData("key", "refusal")
  @TestData("key", "resume")
  @TestData("key", "binding")
  @TestData("key", "session")
  @TestData("tray", "refusal")
  @TestData("tray", "resume")
  @TestData("tray", "binding")
  @TestData("tray", "session")
  @TestData("app", "refusal")
  @TestData("app", "resume")
  @TestData("app", "binding")
  @TestData("app", "session")
  public async stopsAgentsAgainAtOnceAndNamesThatStopAfterEachChange(sender: string, change: string): Promise<void> {
    const fixture = await StopKeyControllerTests.startActingAsync("win32");
    const isRefused = change === "refusal";
    if (isRefused)
      fixture.connection.answers.set("desktop.runCommand", StopKeyControllerTests.refusal());
    StopKeyControllerTests.ask(fixture, "key");
    if (!isRefused)
      fixture.send("agentControl", { isStopped: true, isActing: true });
    await setImmediate();
    fixture.connection.answers.set("desktop.runCommand", Response.success("r", null));
    if (change === "session")
      fixture.send("agentControl", { isStopped: true, isActing: false });
    fixture.send("agentControl", { isStopped: false, isActing: true });
    if (change === "binding")
      fixture.send("settingsChanged", { name: "desktop.keyBindings", value: { "desktop.stopAgentControl": "Ctrl+Alt+F12" }, isSet: true });

    if (sender !== "app")
      StopKeyControllerTests.ask(fixture, sender, change === "binding" ? "Control+Alt+F12" : "Control+Shift+.");
    fixture.send("agentControl", { isStopped: true, isActing: true });
    await setImmediate();

    const second = sender === "key" && change === "binding" ? "Agents were stopped by the stop key Ctrl+Alt+F12." : StopKeyControllerTests.lineOf(sender);
    Assert.areEqual(sender === "app" ? 1 : 2, StopKeyControllerTests.commands(fixture));
    Assert.areEqual((isRefused ? [second] : [StopKeyControllerTests.lineOf("key"), second]).join(","), StopKeyControllerTests.stops(fixture));
    Assert.areEqual(isRefused ? 1 : 0, MainProcessStartFixture.readErrors(fixture.process, "The command desktop.stopAgentControl could not run").length);
  }

  @TestMethod
  public async asksForAStopOnEveryPressAlsoWhileAnEarlierStopIsOnItsWayAndSaysItOnce(): Promise<void> {
    const fixture = await StopKeyControllerTests.startActingAsync("win32");
    MainProcessStartFixture.firstWindow(fixture.electron).isFocusedNow = false;
    const answers = [Promise.withResolvers<Response>(), Promise.withResolvers<Response>(), Promise.withResolvers<Response>()];
    const left = [...answers];
    fixture.connection.deferred.set("desktop.runCommand", () => left.shift()?.promise ?? Promise.reject(new Error("No more stops were expected.")));

    for (let press = 0; press < answers.length; press++)
      StopKeyControllerTests.ask(fixture, "key");
    const asked = StopKeyControllerTests.commands(fixture);
    fixture.send("agentControl", { isStopped: true, isActing: true });
    for (const [index, answer] of answers.entries())
      answer.resolve(index === 0 ? Response.success("r", null) : StopKeyControllerTests.refusal());
    await Condition.waitAsync(() => StopKeyControllerTests.stoppedNotices(fixture).length > 0);
    await setImmediate();

    Assert.areEqual(3, asked);
    Assert.areEqual(1, StopKeyControllerTests.stoppedNotices(fixture).length);
    Assert.areEqual(StopKeyControllerTests.lineOf("key"), StopKeyControllerTests.stops(fixture));
    Assert.areEqual(0, MainProcessStartFixture.readErrors(fixture.process, "The command desktop.stopAgentControl could not run").length);
  }

  @TestMethod
  public async logsTheTraysStopOnceAndEachLaterStopWithItsOwnSource(): Promise<void> {
    const fixture = await StopKeyControllerTests.startActingAsync("win32");

    fixture.click("Stop agents");
    fixture.send("agentControl", { isStopped: true, isActing: true });
    fixture.send("agentControl", { isStopped: true, isActing: false });
    fixture.send("agentControl", { isStopped: false, isActing: true });
    fixture.send("agentControl", { isStopped: true, isActing: true });
    await setImmediate();

    Assert.areEqual(JSON.stringify(["Agents were stopped by Stop agents in the tray.", "Agents were stopped by a command in the app."]),
      JSON.stringify(MainProcessStartFixture.readErrors(fixture.process, "Agents were stopped")));
    Assert.areEqual(0, StopKeyControllerTests.stoppedNotices(fixture).length);
  }

  @TestMethod
  public async stopsAgentsAndLogsWhyNoNoticeShowsWhenTheSystemRefusesNotifications(): Promise<void> {
    const fixture = await StopKeyControllerTests.startActingAsync("win32");
    MainProcessStartFixture.firstWindow(fixture.electron).isFocusedNow = false;
    fixture.electron.notifications.refusal = "Notifications are turned off.";

    await StopKeyControllerTests.stopByKeyAsync(fixture);
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(fixture.process, "The operating system did not show").length > 0);

    Assert.areEqual(JSON.stringify(["The operating system did not show the notice that agents are stopped: Notifications are turned off."]),
      JSON.stringify(MainProcessStartFixture.readErrors(fixture.process, "The operating system did not show")));
  }

  private static async startActingAsync(platform: string): Promise<TrayFixture> {
    const fixture = new TrayFixture(platform);
    await fixture.startAsync();
    fixture.send("agentControl", { isStopped: false, isActing: true });
    return fixture;
  }

  private static async stopByKeyAsync(fixture: TrayFixture): Promise<void> {
    fixture.electron.shortcuts.press("Control+Shift+.");
    await Condition.waitAsync(() => fixture.connection.calls.includes("desktop.runCommand"));
    fixture.send("agentControl", { isStopped: true, isActing: true });
  }

  private static ask(fixture: TrayFixture, sender: string, accelerator: string = "Control+Shift+."): void {
    if (sender === "key")
      fixture.electron.shortcuts.press(accelerator);
    else
      fixture.click("Stop agents");
  }

  private static lineOf(sender: string): string {
    return `Agents were stopped by ${sender === "key" ? "the stop key Ctrl+Shift+." : sender === "tray" ? "Stop agents in the tray" : "a command in the app"}.`;
  }

  private static refusal(): Response {
    return Response.failure("r", new Failure(FailureCode.Unavailable, "The command is not enabled now."));
  }

  private static commands(fixture: TrayFixture): number {
    return fixture.connection.calls.filter(t => t === "desktop.runCommand").length;
  }

  private static stops(fixture: TrayFixture): string {
    return MainProcessStartFixture.readErrors(fixture.process, "Agents were stopped").join(",");
  }

  private static stoppedNotices(fixture: TrayFixture): readonly FakeSystemNotification[] {
    return fixture.electron.notifications.created.filter(t => t.title === StopKeyControllerTests.STOPPED_TITLE);
  }
}
