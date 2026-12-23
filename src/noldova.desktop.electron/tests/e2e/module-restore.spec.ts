/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { copyFile, lstat, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import "@noldova/context.core";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WindowModeFixture } from "./fixtures/window-mode.fixture.ts";

const works: readonly string[] = ["Sending the weekly reminder", "Reading the shared calendar"];

const workMarkerOf = (dataDirectory: string): string => path.join(dataDirectory, "modules", "reminder", "running-work");

const recordAsync = async (mainProcess: MainProcessFixture): Promise<number> =>
  (await PageBridgeFixture.answerAsync(mainProcess.window, "clock.record", null)).readObject("payload").readNumber("readings");

const backUpAndDamageAsync = async (dataDirectory: string): Promise<string> => {
  const database = path.join(dataDirectory, "modules", "clock", "clock.sqlite");
  const folder = path.join(dataDirectory, "backups");
  const backup = path.join(folder, `clock-daily-${new Date().toISOString().replace(/[-:]|\.\d+/gu, String.empty)}.sqlite`);
  await mkdir(folder, { recursive: true });
  await copyFile(database, backup);
  const status = await lstat(backup, { bigint: true });
  await writeFile(`${backup}-record`, [status.dev, status.ino, status.size, status.mtimeNs, status.ctimeNs].join(" "));
  const bytes = await readFile(database);
  bytes.fill(0xff, 0, 16);
  await writeFile(database, bytes);
  await mkdir(path.dirname(workMarkerOf(dataDirectory)), { recursive: true });
  await writeFile(workMarkerOf(dataDirectory), works.join("\n"));
  return backup;
};

const interruptRestoreAsync = async (dataDirectory: string): Promise<void> => {
  const stamp = "20261002T080000Z";
  const database = path.join(dataDirectory, "modules", "clock", "clock.sqlite");
  const backup = await backUpAndDamageAsync(dataDirectory);
  await rm(workMarkerOf(dataDirectory));
  const copy = `${database}-restoring-${stamp}`;
  await copyFile(backup, copy);
  const connection = new DatabaseSync(copy);
  connection.exec("PRAGMA journal_mode = DELETE");
  connection.close();
  const status = await lstat(copy, { bigint: true });
  await writeFile(`${database}-restore`, `${path.basename(backup)}\n${stamp}\nMoving\n\n${[status.ino, status.size, status.mtimeNs].join(" ")}\n|||\n\n`);
};

test.describe("restoring a module's backup", () => {
  test("a module whose database is damaged offers its backup on its card, its page and its notice, and works again once it is restored", async ({ mainProcess }) => {
    await expect(mainProcess.window.locator("[data-fixture-content=clock-face]")).toBeVisible();
    const before = await recordAsync(mainProcess);
    await mainProcess.restartAsync(async () => {
      await backUpAndDamageAsync(mainProcess.dataDirectory);
    });
    const window = mainProcess.window;
    const card = window.locator("nol-module-failure-card");
    const dialog = window.getByRole("dialog", { name: "Restore Clock?" });
    const row = window.locator(".nol-notifications-row").filter({ hasText: "Clock's database is damaged" });

    await expect(card).toHaveText(/Clock didn't start/);
    await expect(card.getByRole("button", { name: /^Restore the backup of .*\d/ })).toBeVisible();
    await expect(card.getByRole("button", { name: "Open backups folder", exact: true })).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Modules");
    await window.keyboard.press("Enter");
    await window.locator(".nol-modules-row[data-module=clock]").click();
    await expect(window.locator("nol-module-actions").getByRole("button", { name: /^Restore the backup of / })).toBeVisible();
    for (const mode of WindowModeFixture.modes) {
      await WindowModeFixture.setAsync(window, mode);
      await mainProcess.checkpointAsync(`module-restore-card-${mode.toLowerCase()}`);
      await window.locator("nol-notifications .nol-notifications-item").click();
      await expect(row.locator(".nol-notifications-action")).toHaveText(["Restore the backup", "Open backups folder"]);
      await mainProcess.checkpointAsync(`module-restore-notice-${mode.toLowerCase()}`);
      await row.getByRole("button", { name: "Restore the backup", exact: true }).click();
      await expect(dialog.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
      await mainProcess.checkpointAsync(`module-restore-question-${mode.toLowerCase()}`);
      await dialog.getByRole("button", { name: "Restore", exact: true }).click();
      await expect(dialog.getByRole("listitem")).toHaveText(works);
      await expect(dialog.getByRole("button", { name: "Stop the work and restore", exact: true })).toBeEnabled();
      await mainProcess.checkpointAsync(`module-restore-work-${mode.toLowerCase()}`);
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(dialog).toHaveCount(0);
    }

    await rm(workMarkerOf(mainProcess.dataDirectory));
    mainProcess.acceptRuntimeEnds();
    await card.getByRole("button", { name: /^Restore the backup of / }).click();
    await dialog.getByRole("button", { name: "Restore", exact: true }).click();
    await dialog.getByRole("button", { name: "Stop the work and restore", exact: true }).click();
    await expect(window.locator("[data-fixture-content=clock-face]")).toBeVisible();
    await expect(dialog).toHaveCount(0);
    const after = await recordAsync(mainProcess);

    expect([before, after]).toEqual([1, 2]);
    await mainProcess.checkpointAsync("module-restore-restored");
  });

  test("a restore that finds another file in the database's place moves it aside, finishes and says where the file is", async ({ mainProcess }) => {
    await expect(mainProcess.window.locator("[data-fixture-content=clock-face]")).toBeVisible();
    const before = await recordAsync(mainProcess);
    await mainProcess.restartAsync(() => interruptRestoreAsync(mainProcess.dataDirectory));
    const window = mainProcess.window;
    const row = window.locator(".nol-notifications-row").filter({ hasText: "Restoring Clock's backup moved a file" });

    await expect(window.locator("[data-fixture-content=clock-face]")).toBeVisible();
    const after = await recordAsync(mainProcess);
    await window.locator("nol-notifications .nol-notifications-item").click();
    await expect(row).toContainText(/Another file was in the database's place\. It is now in .*clock\.sqlite-found-20261002T080000Z\./);
    for (const mode of WindowModeFixture.modes) {
      await WindowModeFixture.setAsync(window, mode);
      await mainProcess.checkpointAsync(`module-restore-found-${mode.toLowerCase()}`);
    }

    expect([before, after]).toEqual([1, 2]);
    const found = await readFile(path.join(mainProcess.dataDirectory, "modules", "clock", "clock.sqlite-found-20261002T080000Z", "clock.sqlite"));
    expect(found.subarray(0, 16).every(t => t === 0xff)).toBe(true);
  });
});
