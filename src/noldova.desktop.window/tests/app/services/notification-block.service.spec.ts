/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { CommandContribution } from "../../../src/app/models/command-contribution";
import { NotificationBlockService } from "../../../src/app/services/notification-block.service";
import { SettingNoteService } from "../../../src/app/services/setting-note.service";
import { ShellCommandsService } from "../../../src/app/services/shell-commands.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("NotificationBlockService", () => {
  let bridge: PreloadBridgeFixture;
  let errors: unknown[];

  const command = (): CommandContribution | undefined => TestBed.inject(ShellCommandsService).commands.find(t => t.name === "desktop.openNotificationSettings");
  const shown = (): readonly unknown[] => {
    const notes = TestBed.inject(SettingNoteService);
    const action = notes.readAction("desktop.doNotDisturb");
    return [notes.read("desktop.doNotDisturb"), action?.title, action?.command, command()?.isEnabled(null), command()?.isApplicable(null)];
  };
  const blocked = ["macOS blocks notifications from this app.", "Open System Settings", "desktop.openNotificationSettings", true, true];
  const silent = [null, undefined, undefined, false, false];

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    errors = [];
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }] });
  });

  afterEach(() => PreloadBridgeFixture.remove());

  it("puts a line with a button under Do not disturb only while the system blocks the notifications", async () => {
    bridge.notificationsBlocked = Promise.resolve(true);
    TestBed.inject(NotificationBlockService);
    await vi.waitFor(() => expect(shown()).toEqual(blocked));

    bridge.changeNotificationsBlocked(false);
    const allowed = shown();
    bridge.changeNotificationsBlocked(true);

    expect([allowed, shown()]).toEqual([silent, blocked]);
  });

  it("opens the system's settings with the button's command", async () => {
    await command()?.runAsync(null);

    expect(bridge.notificationSettingsOpened).toBe(1);
  });

  it("says nothing while it isn't known, and reports a failed reading", async () => {
    const failure = new Error("The main process did not answer.");
    bridge.notificationsBlocked = Promise.reject(failure);
    TestBed.inject(NotificationBlockService);
    const before = shown();
    await vi.waitFor(() => expect(errors).toEqual([failure]));

    expect([before, shown()]).toEqual([silent, silent]);
  });

  it("keeps a change that comes before the first answer", async () => {
    let answer: (isBlocked: boolean) => void = () => undefined;
    const first = new Promise<boolean>(resolve => answer = resolve);
    bridge.notificationsBlocked = first;
    TestBed.inject(NotificationBlockService);
    bridge.changeNotificationsBlocked(true);
    answer(false);
    await first;
    await Promise.resolve();

    expect(shown()).toEqual(blocked);
  });

  it("says nothing with a first answer that comes once the window has closed", async () => {
    let answer: (isBlocked: boolean) => void = () => undefined;
    const first = new Promise<boolean>(resolve => answer = resolve);
    bridge.notificationsBlocked = first;
    TestBed.inject(NotificationBlockService);
    const notes = TestBed.inject(SettingNoteService);
    TestBed.resetTestingModule();
    answer(true);
    await first;
    await Promise.resolve();

    expect(notes.read("desktop.doNotDisturb")).toBeNull();
  });

  it("listens no more once the window has closed", () => {
    TestBed.inject(NotificationBlockService);
    const notes = TestBed.inject(SettingNoteService);
    TestBed.resetTestingModule();

    bridge.changeNotificationsBlocked(true);

    expect(notes.read("desktop.doNotDisturb")).toBeNull();
  });
});
