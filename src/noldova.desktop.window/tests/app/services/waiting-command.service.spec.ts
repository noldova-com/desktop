/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Dialog } from "@angular/cdk/dialog";
import { Component, ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { JsonException, type JsonValue } from "@noldova/context.json";
import { DialogService } from "@noldova/ui.components.angular";

import { CommandContribution } from "../../../src/app/models/command-contribution";
import { CommandService } from "../../../src/app/services/command.service";
import { PreloadBridgeService } from "../../../src/app/services/preload-bridge.service";
import { WaitingCommandService } from "../../../src/app/services/waiting-command.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

@Component({
  template: `<button type="button" class="inside">Keep</button>`
})
class OpenDialogComponent {
}

describe("WaitingCommandService", () => {
  let errors: unknown[];
  let ran: JsonValue[];
  let bridge: PreloadBridgeFixture;

  beforeEach(() => {
    errors = [];
    ran = [];
    TestBed.configureTestingModule({
      providers: [{ provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }]
    });
    bridge = PreloadBridgeFixture.install();
    TestBed.inject(CommandService).setCommands([
      new CommandContribution("notes.open", "Open", "note", null, t => {
        ran.push(t);
        return Promise.resolve(null);
      })
    ]);
  });

  afterEach(() => {
    PreloadBridgeFixture.remove();
  });

  it("runs the command given before the window's modules were ready once they are", async () => {
    const service = TestBed.inject(WaitingCommandService);
    bridge.waitingCommands.push({ name: "notes.open", arguments: { note: "7" } });

    bridge.publishCommandWaiting();
    const before = bridge.commandTakes;
    service.start();

    await vi.waitFor(() => expect(ran).toEqual([{ note: "7" }]));
    expect(before).toBe(0);
    expect(errors).toEqual([]);
  });

  it("runs a command given later at once, and does nothing for one no module offers any more", async () => {
    TestBed.inject(WaitingCommandService).start();

    bridge.waitingCommands.push({ name: "notes.gone", arguments: null });
    bridge.publishCommandWaiting();
    bridge.waitingCommands.push({ name: "notes.open", arguments: { note: "8" } });
    bridge.publishCommandWaiting();

    await vi.waitFor(() => expect(ran).toEqual([{ note: "8" }]));
    expect(errors).toEqual([]);
  });

  it("runs every command given before the window's modules were ready, in order, also after one that fails", async () => {
    const service = TestBed.inject(WaitingCommandService);
    const failure = new Error("The note is gone.");
    TestBed.inject(CommandService).setCommands([
      new CommandContribution("notes.open", "Open", "note", null, t => {
        ran.push(t);
        return ran.length === 1 ? Promise.reject(failure) : Promise.resolve(null);
      })
    ]);
    bridge.waitingCommands.push({ name: "notes.open", arguments: { note: "7" } }, { name: "notes.open", arguments: { note: "8" } });
    bridge.publishCommandWaiting();
    bridge.publishCommandWaiting();

    service.start();

    await vi.waitFor(() => expect(ran).toEqual([{ note: "7" }, { note: "8" }]));
    expect(errors).toEqual([failure]);
  });

  it("runs one command at a time, so a click during a slow one waits for it", async () => {
    let finish: (value: null) => void = () => undefined;
    const slow = new Promise<null>(resolve => finish = resolve);
    TestBed.inject(CommandService).setCommands([
      new CommandContribution("notes.open", "Open", "note", null, t => {
        ran.push(t);
        return ran.length === 1 ? slow : Promise.resolve(null);
      })
    ]);
    const service = TestBed.inject(WaitingCommandService);
    bridge.waitingCommands.push({ name: "notes.open", arguments: { note: "7" } }, { name: "notes.open", arguments: { note: "8" } });
    service.start();
    await vi.waitFor(() => expect(ran).toEqual([{ note: "7" }]));

    bridge.waitingCommands.push({ name: "notes.open", arguments: { note: "9" } });
    bridge.publishCommandWaiting();
    bridge.publishCommandWaiting();
    const takesWhileSlow = bridge.commandTakes;
    finish(null);

    await vi.waitFor(() => expect(ran).toEqual([{ note: "7" }, { note: "8" }, { note: "9" }]));
    expect(takesWhileSlow).toBe(1);
    expect(errors).toEqual([]);
  });

  it("runs the next click once a command opens a dialog that stays open, and reports how that command ends", async () => {
    const failure = new Error("The note wasn't kept.");
    let fail: (error: Error) => void = () => undefined;
    const closed = new Promise<null>((_resolve, reject) => fail = reject);
    TestBed.inject(CommandService).setCommands([
      new CommandContribution("notes.open", "Open", "note", null, t => {
        ran.push(t);
        if (ran.length > 1)
          return Promise.resolve(null);
        TestBed.inject(DialogService).open(OpenDialogComponent, ".inside");
        return closed;
      })
    ]);
    bridge.waitingCommands.push({ name: "notes.open", arguments: { note: "7" } }, { name: "notes.open", arguments: { note: "8" } });

    TestBed.inject(WaitingCommandService).start();
    await vi.waitFor(() => expect(ran).toEqual([{ note: "7" }, { note: "8" }]));
    const isDialogOpen = TestBed.inject(DialogService).isOpen;
    fail(failure);

    await vi.waitFor(() => expect(errors).toEqual([failure]));
    expect(isDialogOpen).toBe(true);
    TestBed.inject(Dialog).closeAll();
  });

  it("runs the next click once a command asks for a folder in the system's dialog", async () => {
    const asked = vi.spyOn(bridge, "chooseFolder").mockReturnValue(new Promise<unknown>(() => undefined));
    TestBed.inject(CommandService).setCommands([
      new CommandContribution("notes.open", "Open", "note", null, async t => {
        ran.push(t);
        return ran.length === 1 ? await TestBed.inject(PreloadBridgeService).chooseFolderAsync({}) : null;
      })
    ]);
    bridge.waitingCommands.push({ name: "notes.open", arguments: { note: "7" } }, { name: "notes.open", arguments: { note: "8" } });

    TestBed.inject(WaitingCommandService).start();

    await vi.waitFor(() => expect(ran).toEqual([{ note: "7" }, { note: "8" }]));
    expect(asked).toHaveBeenCalledOnce();
    expect(errors).toEqual([]);
  });

  it.each([
    ["its connection closes", "Disconnected"],
    ["its module stops", "Internal"]
  ])("runs the next click once a command's open request ends because %s", async (_cause, code) => {
    let end: (answer: JsonValue) => void = () => undefined;
    bridge.responses.set("notes.read", new Promise<JsonValue>(resolve => end = resolve));
    TestBed.inject(CommandService).setCommands([
      new CommandContribution("notes.open", "Open", "note", null, async t => {
        ran.push(t);
        return ran.length === 1 ? await TestBed.inject(PreloadBridgeService).requestAsync("notes.read", null) : null;
      })
    ]);
    bridge.waitingCommands.push({ name: "notes.open", arguments: { note: "7" } }, { name: "notes.open", arguments: { note: "8" } });
    TestBed.inject(WaitingCommandService).start();
    await vi.waitFor(() => expect(bridge.requests).toContainEqual(["notes.read", null]));
    const ranBeforeTheEnd = [...ran];

    end({ failure: { code, message: "The request ended." } });

    await vi.waitFor(() => expect(ran).toEqual([{ note: "7" }, { note: "8" }]));
    expect(ranBeforeTheEnd).toEqual([{ note: "7" }]);
    expect(errors).toHaveLength(1);
  });

  it("takes again for a click that comes while it finds nothing left", async () => {
    const service = TestBed.inject(WaitingCommandService);

    service.start();
    const takes = bridge.commandTakes;
    bridge.waitingCommands.push({ name: "notes.open", arguments: { note: "7" } });
    bridge.publishCommandWaiting();
    const takesAtOnce = bridge.commandTakes;

    await vi.waitFor(() => expect(ran).toEqual([{ note: "7" }]));
    expect([takes, takesAtOnce]).toEqual([1, 1]);
  });

  it("reports a command it can't read", async () => {
    bridge.waitingCommands.push({ name: 7 });

    TestBed.inject(WaitingCommandService).start();

    await vi.waitFor(() => expect(errors).toHaveLength(1));
    expect(errors[0]).toBeInstanceOf(JsonException);
  });
});
