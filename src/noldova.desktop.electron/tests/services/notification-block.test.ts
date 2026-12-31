/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { Response } from "@noldova/desktop.protocol";

import { Resources } from "../../src/resources.js";
import { DeviceState } from "../../src/services/device-state.js";
import { NotificationBlock } from "../../src/services/notification-block.js";
import { SentNotificationHost } from "../../src/services/sent-notification-host.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDeviceFileStore } from "../fixtures/fake-device-file-store.fixture.js";
import { FakeNotificationHost } from "../fixtures/fake-notification-host.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { TrayFixture } from "../fixtures/tray.fixture.js";

@TestClass
export class NotificationBlockTests {
  private static readonly DENIED: number = 1;
  private static readonly ALLOWED: number = 2;

  private readonly host: FakeNotificationHost = new FakeNotificationHost();
  private readonly store: FakeDeviceFileStore = new FakeDeviceFileStore();
  private readonly logs: string[] = [];
  private readonly told: boolean[] = [];

  @TestMethod
  public async saysNothingUntilTheAppWasAllowedOnceThenTellsWhenItIsBlockedAndAllowedAgain(): Promise<void> {
    const block = this.create();
    const answers: boolean[] = [];

    for (const status of [1, 2, 1, 1, 2])
      answers.push(await this.checkAsync(block, status));

    Assert.areEqual("false,false,true,true,false", answers.join());
    Assert.areEqual("true,false", this.told.join());
    Assert.areEqual(JSON.stringify([{ notificationsAllowed: true }]), JSON.stringify(this.store.writes));
  }

  @TestMethod
  public async remembersAcrossStartsThatTheAppWasAllowed(): Promise<void> {
    await this.checkAsync(this.create(), NotificationBlockTests.ALLOWED);

    Assert.isTrue(await this.checkAsync(this.create(), NotificationBlockTests.DENIED));
  }

  @TestMethod
  public async countsAsAskedOnceAnEarlierStartHasSentANotification(): Promise<void> {
    const first = this.create();
    const before = await this.checkAsync(first, NotificationBlockTests.DENIED);
    await first.noteSentAsync();
    await first.noteSentAsync();
    const sameStart = await this.checkAsync(first, NotificationBlockTests.DENIED);
    const second = this.create();
    const nextStart = await this.checkAsync(second, NotificationBlockTests.DENIED);
    await second.noteSentAsync();

    Assert.areEqual("false,false,true", [before, sameStart, nextStart].join());
    Assert.areEqual(JSON.stringify([{ notificationSent: true }]), JSON.stringify(this.store.writes));
  }

  @TestMethod
  public async doesntCountANotificationOfThisStartThatCameBeforeTheFirstLook(): Promise<void> {
    const block = this.create();
    this.host.readStatusAsync = () => Promise.resolve(NotificationBlockTests.DENIED);
    await block.noteSentAsync();

    Assert.isFalse(await block.checkAsync());
  }

  @TestMethod
  @TestData(null, 1, false)
  @TestData(null, 2, false)
  @TestData("notificationsAllowed", 1, true)
  @TestData("notificationsAllowed", 2, false)
  @TestData("notificationSent", 1, true)
  @TestData("notificationSent", 2, false)
  public async saysItOnlyWhenDeniedAndAllowedOnceOrSentEarlier(known: string | null, status: number, expected: boolean): Promise<void> {
    this.store.kept = Object.isNull(known) ? null : { [known]: true };

    Assert.areEqual(expected, await this.checkAsync(this.create(), status));
  }

  @TestMethod
  @TestData(0)
  @TestData(3)
  @TestData(7)
  public async saysNothingForAnyOtherStatus(status: number): Promise<void> {
    this.store.kept = { notificationsAllowed: true, notificationSent: true };

    Assert.isFalse(await this.checkAsync(this.create(), status));
  }

  @TestMethod
  public async takesItsWordBackAndLogsOnceWhenTheStatusCantBeRead(): Promise<void> {
    this.store.kept = { notificationsAllowed: true };
    const block = this.create();
    await this.checkAsync(block, NotificationBlockTests.DENIED);
    this.host.readStatusAsync = () => Promise.reject(new Error("no answer"));

    const answers = [await block.checkAsync(), await block.checkAsync()];

    Assert.areEqual("false,false", answers.join());
    Assert.areEqual("true,false", this.told.join());
    Assert.areEqual("The app can't read whether the system blocks its notifications, so Settings says nothing about it: Error: no answer", this.logs.join("|"));
  }

  @TestMethod
  public async keepsTheLaterOfTwoAnswersThatOvertakeEachOther(): Promise<void> {
    this.store.kept = { notificationsAllowed: true };
    const block = this.create();
    const [first, second] = [Promise.withResolvers<number>(), Promise.withResolvers<number>()];
    const reads = [first.promise, second.promise];
    this.host.readStatusAsync = () => reads.shift() ?? Promise.reject(new Error("too many"));
    const checks = [block.checkAsync(), block.checkAsync()];

    second.resolve(NotificationBlockTests.ALLOWED);
    await checks[1];
    first.resolve(NotificationBlockTests.DENIED);

    Assert.areEqual("false,false", (await Promise.all(checks)).join());
    Assert.areEqual("", this.told.join());
  }

  @TestMethod
  public async saysThatItIsBlockedOnceAnOlderAnswerShowsThatItWasAllowed(): Promise<void> {
    const block = this.create();
    const [first, second] = [Promise.withResolvers<number>(), Promise.withResolvers<number>()];
    const reads = [first.promise, second.promise];
    this.host.readStatusAsync = () => reads.shift() ?? Promise.reject(new Error("too many"));
    const checks = [block.checkAsync(), block.checkAsync()];

    second.resolve(NotificationBlockTests.DENIED);
    const newer = await checks[1];
    first.resolve(NotificationBlockTests.ALLOWED);

    Assert.areEqual("false,true", [newer, await checks[0]].join());
    Assert.areEqual("true", this.told.join());
    Assert.areEqual(JSON.stringify([{ notificationsAllowed: true }]), JSON.stringify(this.store.writes));
  }

  @TestMethod
  public async countsANotificationAsSentOnlyOnceTheSystemWasAskedToShowIt(): Promise<void> {
    const first = this.create();
    this.host.readStatusAsync = () => Promise.resolve(NotificationBlockTests.DENIED);
    const sent = new SentNotificationHost(this.host, () => void first.noteSentAsync());
    const refused = this.host.create({ title: "Refused" });
    refused.show = () => {
      throw new Error("no display");
    };
    const create = this.host.create.bind(this.host);
    this.host.create = () => refused;
    const broken = sent.create({ title: "Refused" });
    Assert.areEqual("no display", Assert.throws(() => broken.show(), Error).message);
    const afterRefusal = await this.checkAsync(this.create(), NotificationBlockTests.DENIED);

    this.host.create = create;
    const notification = sent.create({ title: "Shown" });
    const beforeShow = this.store.writes.length;
    notification.show();
    await Condition.waitAsync(() => this.store.writes.length === 1);

    Assert.areEqual("false,0,true", [afterRefusal, beforeShow, await this.checkAsync(this.create(), NotificationBlockTests.DENIED)].join());
  }

  @TestMethod
  public async saysNothingAndOpensNothingWhereTheSystemDoesntTell(): Promise<void> {
    const block = this.create();
    await block.noteSentAsync();

    Assert.areEqual("0", String(this.store.writes.length));
    Assert.areEqual("false,false", [await block.checkAsync(), await block.openSettingsAsync()].join());
    Assert.areEqual("0 0", `${this.told.length} ${this.logs.length}`);
  }

  @TestMethod
  public async opensTheSystemsSettingsAndLogsWhenTheyDont(): Promise<void> {
    const block = this.create();
    this.host.openSettingsAsync = () => Promise.resolve();
    const opened = await block.openSettingsAsync();
    this.host.openSettingsAsync = () => Promise.reject(new Error("refused"));

    Assert.areEqual("true,false", [opened, await block.openSettingsAsync()].join());
    Assert.areEqual("The system's notification settings did not open: Error: refused", this.logs.join("|"));
  }

  @TestMethod
  public async remembersANotificationThatAModulePosted(): Promise<void> {
    const fixture = new TrayFixture("darwin");
    fixture.electron.notifications.readStatusAsync = () => Promise.resolve(NotificationBlockTests.DENIED);
    fixture.connection.answers.set("desktop.notifications", Response.success("r", { notifications: [], isDoNotDisturb: false, mutedModules: [], sequence: 0 }));
    await fixture.startAsync();
    await MainProcessStartFixture.showAsync(fixture.electron, "darwin", MainProcessStartFixture.firstWindow(fixture.electron));
    await fixture.electron.ipcMain.invoke("desktop:request", MainProcessStartFixture.trustedEvent("darwin"), "desktop.notifications", {});

    fixture.send("notifications", { notifications: [TrayFixture.notification(1, "Posted")], quietDevices: [], mutedModules: [], sequence: 1 });
    await Condition.waitAsync(() => fixture.files.state.kept?.["notificationSent"] === true);

    Assert.areEqual("Posted", fixture.electron.notifications.created.map(t => t.title).join());
  }

  @TestMethod
  public async remembersANotificationOfTheTray(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.electron.notifications.readStatusAsync = () => Promise.resolve(NotificationBlockTests.DENIED);
    await fixture.startAsync();
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    await MainProcessStartFixture.showAsync(fixture.electron, "win32", window);

    window.close();
    await MainProcessStartFixture.answerSaveAsync(fixture.electron, "win32", window, 1);
    await Condition.waitAsync(() => fixture.files.state.kept?.["notificationSent"] === true);

    Assert.areEqual("Noldova Desktop Sample is still running", fixture.electron.notifications.created.map(t => t.title).join());
  }

  @TestMethod
  public async writesToTheAppsLogWhenItCantReadTheStatus(): Promise<void> {
    const fixture = new TrayFixture("darwin");
    fixture.electron.notifications.readStatusAsync = () => Promise.reject(new Error("no answer"));
    await fixture.startAsync();

    const blocked = await fixture.electron.ipcMain.invoke("desktop:readNotificationsBlocked", MainProcessStartFixture.trustedEvent("darwin"));

    Assert.areEqual(false, blocked);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(fixture.process, "The app can't read whether the system blocks its notifications, so Settings says nothing about it: Error: no answer").length);
  }

  @TestMethod
  public namesTheAppsOwnPageOfTheSystemsNotificationSettings(): void {
    Assert.areEqual("x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=com.example.notes", Resources.formatMacNotificationSettings("com.example.notes"));
  }

  @TestMethod
  public async looksAgainWhenAWindowGetsTheFocusAndTellsOnlyTrustedWindows(): Promise<void> {
    const fixture = new TrayFixture("darwin");
    const { notifications, ipcMain } = fixture.electron;
    fixture.files.state.kept = { notificationsAllowed: true };
    notifications.readStatusAsync = () => Promise.resolve(NotificationBlockTests.DENIED);
    notifications.openSettingsAsync = () => Promise.resolve();
    await fixture.startAsync();
    const event = MainProcessStartFixture.trustedEvent("darwin");
    const stranger = { ...event, senderFrame: null };
    const window = MainProcessStartFixture.firstWindow(fixture.electron);

    const blocked = await ipcMain.invoke("desktop:readNotificationsBlocked", event);
    const opened = await ipcMain.invoke("desktop:openNotificationSettings", event);
    const refused = [await ipcMain.invoke("desktop:readNotificationsBlocked", stranger), await ipcMain.invoke("desktop:openNotificationSettings", stranger)];
    notifications.readStatusAsync = () => Promise.resolve(NotificationBlockTests.ALLOWED);
    window.gainFocus();
    await Condition.waitAsync(() => window.webContents.sent.filter(t => t[0] === "desktop:notificationsBlocked").length > 1);

    Assert.areEqual("[true,false]", JSON.stringify(window.webContents.sent.filter(t => t[0] === "desktop:notificationsBlocked").map(t => t[1])));
    const after = await ipcMain.invoke("desktop:readNotificationsBlocked", event);
    Assert.areEqual("[true,true,null,false,false]", JSON.stringify([blocked, opened, ...refused, after]));
  }

  private create(): NotificationBlock {
    return new NotificationBlock(this.host, new DeviceState(this.store, t => this.logs.push(t)), t => this.logs.push(t), t => this.told.push(t));
  }

  private checkAsync(block: NotificationBlock, status: number): Promise<boolean> {
    this.host.readStatusAsync = () => Promise.resolve(status);
    return block.checkAsync();
  }
}
