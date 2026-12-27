/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import { SettingsFixture } from "./settings.fixture.ts";

export class TrayFixture {
  public static async turnOffAsync(mainProcess: MainProcessFixture): Promise<void> {
    if (await PageBridgeFixture.evaluateAsync(mainProcess.window, t => t.readTrayAvailable()) !== true)
      return;
    const state = path.join(mainProcess.root, "device", mainProcess.instanceFileOf("device-state.json"));
    await SettingsFixture.openPageAsync(mainProcess.window, "Notifications");
    await mainProcess.window.locator("nol-setting-row[data-setting=\"desktop.trayIcon\"]").getByRole("checkbox").click();
    await expect.poll(async () => existsSync(state) ? JsonReader.parse(await readFile(state, "utf8")).toJson() : null).toMatchObject({ trayIcon: false });
  }
}
