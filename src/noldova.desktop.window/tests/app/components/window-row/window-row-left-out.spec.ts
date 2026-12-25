/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type WritableSignal, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { userEvent } from "vitest/browser";

import { ModuleState, NotificationState } from "@noldova/desktop.protocol";
import { DefaultTheme, ThemeMode } from "@noldova/ui.components.angular";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { WindowRowComponent } from "../../../../src/app/components/window-row/window-row.component";
import { UpdateStateKind } from "../../../../src/app/enums/update-state-kind";
import { BuildTokens } from "../../../../src/app/models/build-tokens";
import { ModuleFailure } from "../../../../src/app/models/module-failure";
import { UpdateState } from "../../../../src/app/models/update-state";
import { SearchService } from "../../../../src/app/services/search.service";
import { UpdateService } from "../../../../src/app/services/update.service";
import { WindowPartHostService } from "../../../../src/app/services/window-part-host.service";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { NotificationsFixture } from "../../../fixtures/notifications.fixture";
import { WindowPartHostFixture } from "../../../fixtures/window-part-host.fixture";

describe("The window row's parts an app can leave out", () => {
  let fixture: ComponentFixture<WindowRowComponent>;
  let notifications: NotificationsFixture;
  let modules: WindowPartHostFixture;
  let update: WritableSignal<UpdateState>;

  afterEach(async () => {
    await userEvent.unhover(document.body);
    AppearanceFixture.reset();
    NotificationsFixture.remove();
  });

  async function renderAsync(leftDock: boolean | undefined, navigation: boolean | undefined, statusBar: boolean): Promise<HTMLElement> {
    modules = new WindowPartHostFixture();
    update = signal(UpdateState.off);
    TestBed.configureTestingModule({
      providers: [
        { provide: SearchService, useValue: { placeholder: signal("Search commands and settings") } },
        { provide: WindowPartHostService, useValue: modules },
        { provide: UpdateService, useValue: { state: update } },
        { provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, leftDock, navigation } },
        { provide: BuildTokens.statusBar, useValue: statusBar }
      ]
    });
    notifications = NotificationsFixture.install();
    AppearanceFixture.apply(DefaultTheme.theme, ThemeMode.Light);
    fixture = TestBed.createComponent(WindowRowComponent);
    await fixture.whenStable();
    const row = DomFixture.host(fixture);
    row.style.width = "1200px";
    return row;
  }

  function buttons(row: HTMLElement): readonly string[] {
    return ["left-dock", "back", "forward", "settings"].filter(t => !Object.isNull(row.querySelector(`.nol-window-row-${t}`)));
  }

  function notices(row: HTMLElement): readonly string[] {
    return DomFixture.all(row, ".nol-window-row-notices button").map(t => t.className.split(" ")[0] ?? String.empty);
  }

  for (const [leftDock, navigation, expected] of [
    [undefined, undefined, ["left-dock", "back", "forward", "settings"]],
    [true, true, ["left-dock", "back", "forward", "settings"]],
    [false, true, ["back", "forward", "settings"]],
    [true, false, ["left-dock"]],
    [false, false, []]
  ] as const)
    it(`shows ${expected.join(", ") || "none of its own buttons"} with the left dock's button ${String(leftDock)} and the navigation ${String(navigation)}`, async () => {
      const row = await renderAsync(leftDock, navigation, true);

      expect([buttons(row), row.querySelector(".nol-window-row-notices")]).toEqual([expected, null]);
    });

  it("holds the update, the unread notifications and the modules that didn't start at its end without a status bar, and takes no room while there is none", async () => {
    const row = await renderAsync(true, true, false);
    const quiet = [notices(row), DomFixture.one(row, ".nol-window-row-notices").getBoundingClientRect().width];

    update.set(new UpdateState(UpdateStateKind.Ready, "1.3.0", null, null, null, false));
    notifications.stateValue.set(new NotificationState([NotificationsFixture.createNotification(1, "clock.alarm", "Alarm")], false, [], 0));
    modules.failures.set([new ModuleFailure("clock", "Clock", ModuleState.Failed, "Its runtime part failed to activate.", ["clock.face"])]);
    await fixture.whenStable();
    const boxes = DomFixture.all(row, ".nol-window-row-notices button").map(t => t.getBoundingClientRect());
    const rowBox = row.getBoundingClientRect();

    expect(quiet).toEqual([[], 0]);
    expect(notices(row)).toEqual(["nol-update-item", "nol-notifications-item", "nol-module-failures-item"]);
    expect(boxes.every(t => t.top >= rowBox.top && t.bottom <= rowBox.bottom && t.right <= rowBox.right)).toBe(true);
    expect(getComputedStyle(DomFixture.one(row, ".nol-window-row-notices")).getPropertyValue("app-region")).toBe("no-drag");
  });

  it("opens the notifications below the row's bell", async () => {
    const row = await renderAsync(true, true, false);
    notifications.stateValue.set(new NotificationState([NotificationsFixture.createNotification(1, "clock.alarm", "Alarm")], false, [], 0));
    await fixture.whenStable();
    const bell = DomFixture.oneOf(row, "button.nol-notifications-item", HTMLButtonElement);

    bell.click();
    await fixture.whenStable();

    expect(DomFixture.present(NotificationsFixture.findPopover()).getBoundingClientRect().top).toBeGreaterThanOrEqual(bell.getBoundingClientRect().bottom);
    expect(notifications.calls).toEqual(["read"]);
  });
});
