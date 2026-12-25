/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { stat } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import "@noldova/context.core";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";

const text = process.platform === "darwin" ? "Your Keychain can't be opened." : "Your system's keyring can't be opened.";
const temporary = /The sites of module "pages" open without their saved sign-ins, which this start can't decrypt\. Nothing they save is kept\./u;
const unprotected = /This system protects no secrets, so no web view's session is kept for the next start\./u;

function readCookies(file: string): readonly string[] {
  const database = new DatabaseSync(file, { readOnly: true });
  try {
    return database.prepare("SELECT name, substr(encrypted_value, 1, 3) AS mark FROM cookies ORDER BY name").all()
      .map(t => `${String(t["name"])} ${t["mark"] instanceof Uint8Array ? Buffer.from(t["mark"]).toString() : String.empty}`);
  }
  finally {
    database.close();
  }
}

function protect(file: string): void {
  const database = new DatabaseSync(file);
  try {
    database.prepare("UPDATE cookies SET value = '', encrypted_value = ?").run(Buffer.from("v11 no key of this test opens it"));
  }
  finally {
    database.close();
  }
}

test.describe("saved sign-ins a start can't open", () => {
  test.skip(process.platform === "win32", "On Windows the engine makes a new key where the old one is lost.");

  test("stay in their file while the sites open in a session that keeps nothing, under a line that says so at every start", async ({ mainProcess }) => {
    const sessions = await WebViewSessionsFixture.startAsync(mainProcess);
    try {
      await expect(mainProcess.window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(mainProcess.window, "Open the keeping page");
      await mainProcess.window.keyboard.press("Enter");
      await sessions.waitForViewsAsync();
      await sessions.openAsync("first");
      await expect(sessions.title).toHaveText("First");
      await sessions.runAsync("document.cookie = 'saved=yes; max-age=86400'");
      const file = path.join(await mainProcess.application.evaluate(({ app }) => app.getPath("sessionData")), "Partitions", "pages.main", "Cookies");
      await mainProcess.prepareStartsAsync(t => t.evaluate(({ safeStorage }) => {
        safeStorage.encryptStringAsync = () => Promise.reject(new Error("The key was refused."));
      }));

      await mainProcess.restartAsync(async () => {
        expect((await stat(file)).isFile()).toBe(true);
        protect(file);
      });
      for (const name of ["one", "two"]) {
        await sessions.waitForViewsAsync();
        await sessions.openAsync("first");
        await expect(sessions.title).toHaveText("First");
        await expect(mainProcess.window.getByRole("status").filter({ hasText: text })).toBeVisible();
        if (name === "one")
          await mainProcess.checkpointAsync("saved-sign-ins");
        expect(await sessions.runAsync("document.cookie")).toBe(String.empty);
        await sessions.runAsync(`document.cookie = '${name}=yes; max-age=86400'`);
        expect(await sessions.runAsync("document.cookie")).toBe(`${name}=yes`);
        await mainProcess.restartAsync();
        expect(readCookies(file)).toEqual(["saved v11"]);
      }
      expect(mainProcess.acceptFailures(temporary).length).toBeGreaterThanOrEqual(2);
      mainProcess.acceptFailures(unprotected);
    }
    finally {
      await sessions.stopAsync();
    }
  });
});
