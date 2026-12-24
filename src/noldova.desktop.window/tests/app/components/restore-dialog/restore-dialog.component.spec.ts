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
import { userEvent } from "vitest/browser";

import { DatabaseRestoreService } from "../../../../src/app/services/database-restore.service";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { ModuleStatusFixture } from "../../../fixtures/module-status.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";
import { TimeFormatsFixture } from "../../../fixtures/time-formats.fixture";

describe("RestoreDialogComponent", () => {
  const madeAt = new Date(2026, 11, 22, 9, 5).toISOString();
  let bridge: PreloadBridgeFixture;
  let restores: DatabaseRestoreService;
  let errors: unknown[];

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    errors = [];
    TestBed.configureTestingModule({
      providers: [new TimeFormatsFixture().provider, { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }]
    });
    ModuleStatusFixture.report(ModuleStatusFixture.create("notes", "Notes"));
    restores = TestBed.inject(DatabaseRestoreService);
  });

  afterEach(async () => {
    restores.cancel();
    await vi.waitFor(() => expect(document.querySelector("nol-restore-dialog")).toBeNull());
    PreloadBridgeFixture.remove();
  });

  function button(choice: string): HTMLButtonElement {
    return DomFixture.oneOf(document, `[data-nol-restore=${choice}]`, HTMLButtonElement);
  }

  function texts(selector: string): string[] {
    return [...document.querySelectorAll(selector)].map(t => (t.textContent ?? String.empty).trim());
  }

  function answer(work: readonly string[]): unknown {
    return { failure: { code: "Conflict", message: "Work is in progress.", details: { ids: work.map(t => `id of ${t}`), descriptions: [...work] } } };
  }

  async function askAsync(): Promise<void> {
    restores.ask("notes", madeAt);
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Cancel")));
  }

  it("names the module and the backup's time, starts on Cancel, and restores only once the person says so", async () => {
    await askAsync();
    const asked = [texts(".nol-dialog-title"), texts(".nol-restore-text"), texts(".nol-dialog-actions button"), [...bridge.requests]];

    button("Restore").click();

    await vi.waitFor(() => expect(document.querySelector("nol-restore-dialog")).toBeNull());
    expect(asked).toEqual([
      ["Restore Notes?"],
      ["Notes goes back to its backup of Dec 22, 2026, 9:05 AM. Anything saved after that will be missing. The damaged file stays in the data folder."],
      ["Cancel", "Restore"], []]);
    expect(bridge.requests).toEqual([["desktop.restoreDatabase", { module: "notes", backupMadeAt: madeAt, confirmedWork: [] }]]);
    expect([restores.question(), restores.isAsking(), errors]).toEqual([null, false, []]);
  });

  it("asks again with what is running, and stops it only once the person says so", async () => {
    bridge.responses.set("desktop.restoreDatabase", answer(["One", "Two", "Three", "Four", "Five", "Six"]));
    await askAsync();
    button("Restore").click();
    await vi.waitFor(() => expect(texts(".nol-restore-list li")).toEqual(["One", "Two", "Three", "Four", "Five", "and 1 more"]));
    const asked = [texts(".nol-restore-text").at(-1), texts(".nol-dialog-actions button")];
    bridge.responses.delete("desktop.restoreDatabase");

    button("Restore").click();

    await vi.waitFor(() => expect(document.querySelector("nol-restore-dialog")).toBeNull());
    expect(asked).toEqual(["This is still running, and restoring stops it:", ["Cancel", "Stop the work and restore"]]);
    expect(bridge.requests.map(t => t[1])).toEqual([
      { module: "notes", backupMadeAt: madeAt, confirmedWork: [] },
      { module: "notes", backupMadeAt: madeAt, confirmedWork: ["One", "Two", "Three", "Four", "Five", "Six"].map(t => `id of ${t}`) }]);
  });

  it("keeps the open question when another module asks, and restores the module it names", async () => {
    await askAsync();

    restores.ask("clock", new Date(2026, 11, 23, 9, 5).toISOString());
    TestBed.tick();
    const title = texts(".nol-dialog-title");
    button("Restore").click();

    await vi.waitFor(() => expect(document.querySelector("nol-restore-dialog")).toBeNull());
    expect(title).toEqual(["Restore Notes?"]);
    expect(bridge.requests).toEqual([["desktop.restoreDatabase", { module: "notes", backupMadeAt: madeAt, confirmedWork: [] }]]);
  });

  it("closes without a request on Cancel and on Escape", async () => {
    await askAsync();
    button("Cancel").click();
    await vi.waitFor(() => expect(document.querySelector("nol-restore-dialog")).toBeNull());
    await askAsync();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(document.querySelector("nol-restore-dialog")).toBeNull());

    await restores.restoreAsync();

    expect([restores.question(), bridge.requests]).toEqual([null, []]);
  });

  it("sends one request while the first is unanswered, and stays open on Cancel, Escape and Close until the answer comes", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    bridge.responses.set("desktop.restoreDatabase", new Promise(t => { resolve = t; }));
    await askAsync();
    const restoring = restores.restoreAsync();
    await vi.waitFor(() => expect([button("Restore").disabled, button("Cancel").disabled]).toEqual([true, true]));
    const asked = restores.question();
    await restores.restoreAsync();
    button("Cancel").click();
    DomFixture.oneOf(document, ".nol-dialog-close", HTMLButtonElement).focus();
    await userEvent.keyboard("{Escape}");
    DomFixture.oneOf(document, ".nol-dialog-close", HTMLButtonElement).click();
    restores.ask("notes", madeAt);
    const held = [restores.question() === asked, document.querySelectorAll("nol-restore-dialog").length, bridge.requests.length];

    resolve(answer(["Indexing the project"]));
    await restoring;

    expect(held).toEqual([true, 1, 1]);
    expect([restores.question()?.work, restores.isAsking(), errors]).toEqual([["Indexing the project"], false, []]);
    await vi.waitFor(() => expect(button("Cancel").disabled).toBe(false));
  });

  it("closes and reports any other failure", async () => {
    const failures = [
      { code: "NotFound", message: "There is no such backup." }, { code: "Conflict", message: "Work is in progress." }];
    for (const failure of failures) {
      bridge.responses.set("desktop.restoreDatabase", { failure });
      await askAsync();
      button("Restore").click();
      await vi.waitFor(() => expect(document.querySelector("nol-restore-dialog")).toBeNull());
    }

    expect(errors.map(String)).toEqual(failures.map(t => `RuntimeRequestException: ${t.message}`));
  });
});
