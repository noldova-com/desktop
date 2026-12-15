/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { JsonException, type JsonValue } from "@noldova/context.json";

import { CommandContribution } from "../../../src/app/models/command-contribution";
import { CommandService } from "../../../src/app/services/command.service";
import { WaitingCommandService } from "../../../src/app/services/waiting-command.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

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

  it("reports a command it can't read", async () => {
    bridge.waitingCommands.push({ name: 7 });

    TestBed.inject(WaitingCommandService).start();

    await vi.waitFor(() => expect(errors).toHaveLength(1));
    expect(errors[0]).toBeInstanceOf(JsonException);
  });
});
