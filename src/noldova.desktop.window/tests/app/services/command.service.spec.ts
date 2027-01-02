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
import { cdp, userEvent } from "vitest/browser";

import { DialogService } from "@noldova/ui.components.angular";
import { JsonReader, type JsonObject } from "@noldova/context.json";
import { KeyChord } from "@noldova/desktop.protocol";

import { ActionNotConfirmedException } from "../../../src/app/exceptions/action-not-confirmed.exception";
import { CommandNotEnabledException } from "../../../src/app/exceptions/command-not-enabled.exception";
import { CommandNotFoundException } from "../../../src/app/exceptions/command-not-found.exception";
import { RuntimeDisconnectedException } from "../../../src/app/exceptions/runtime-disconnected.exception";
import { BuildTokens } from "../../../src/app/models/build-tokens";
import { CommandContribution } from "../../../src/app/models/command-contribution";
import { CommandKey } from "../../../src/app/models/command-key";
import { PersonPressService } from "../../../src/app/services/person-press.service";
import { CommandService } from "../../../src/app/services/command.service";
import { LayoutService } from "../../../src/app/services/layout.service";
import { InputHoldService } from "../../../src/app/services/input-hold.service";
import { PaneKeysService } from "../../../src/app/services/pane-keys.service";
import { RegionFocusService } from "../../../src/app/services/region-focus.service";
import { ShellCommandsService } from "../../../src/app/services/shell-commands.service";
import { RunningCommandsService } from "../../../src/app/services/running-commands.service";
import { StartupService } from "../../../src/app/services/startup.service";
import { UndoService } from "../../../src/app/services/undo.service";
import { WindowDocumentsService } from "../../../src/app/services/window-documents.service";
import { DomFixture } from "../../fixtures/dom.fixture";
import { FailureFixture } from "../../fixtures/failure.fixture";
import { LayoutFixture } from "../../fixtures/layout.fixture";
import { FullScreenFixture } from "../../fixtures/full-screen.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { ModuleStatusFixture } from "../../fixtures/module-status.fixture";
import { ViewDialogFixture } from "../../fixtures/view-dialog.fixture";

describe("CommandService", () => {
  let errors: unknown[];
  let runs: string[];

  const command = (name: string, key: string | null, failure: Error | null = null): CommandContribution =>
    new CommandContribution(name, name, null, key, async t => {
      runs.push(`${name} ${JSON.stringify(t)}`);
      if (!Object.isNull(failure))
        throw failure;
      return name;
    });

  let bridge: PreloadBridgeFixture;
  let added: Element[];

  function start(platform: string, isDialogOpen: boolean = false, viewModule: string | null = null, isManyWindows: boolean = false): CommandService {
    bridge = PreloadBridgeFixture.install(platform);
    bridge.isManyWindows = isManyWindows;
    TestBed.configureTestingModule({
      providers: [
        { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } },
        { provide: DialogService, useValue: { isOpen: isDialogOpen } },
        ViewDialogFixture.provideShowing(viewModule)
      ]
    });
    return TestBed.inject(CommandService);
  }

  function press(init: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
    document.body.dispatchEvent(event);
    return event;
  }

  function keeper(): HTMLInputElement {
    const element = document.createElement("div");
    element.setAttribute("data-nol-keeps-ctrl-keys", String.empty);
    const input = document.createElement("input");
    element.append(input);
    document.body.append(element);
    added.push(element);
    return input;
  }

  function pressIn(target: Element, init: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  }

  beforeEach(() => {
    errors = [];
    runs = [];
    added = [];
  });

  afterEach(() => {
    added.forEach(t => t.remove());
    PreloadBridgeFixture.remove();
  });

  it("runs a command by name with its arguments and refuses one that is not registered", async () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", null)]);

    expect(await service.runAsync("notes.newNote", { folder: "inbox" })).toBe("notes.newNote");
    expect(await service.runAsync("notes.newNote")).toBe("notes.newNote");
    await expect(service.runAsync("clock.tick")).rejects.toThrowError(CommandNotFoundException);
    expect(runs).toEqual(["notes.newNote {\"folder\":\"inbox\"}", "notes.newNote null"]);
    const shell = TestBed.inject(ShellCommandsService).commands;
    expect(service.commands().slice(0, shell.length)).toEqual(shell);
    expect(service.commands().slice(shell.length).map(t => t.name)).toEqual(["notes.newNote"]);
  });

  it("runs a shortcut pressed in the layer above the page", async () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", "Mod+Alt+Y")]);
    const layer = document.implementation.createHTMLDocument("Layer");
    TestBed.inject(WindowDocumentsService).add(layer);
    const event = new KeyboardEvent("keydown", { key: "y", code: "KeyY", ctrlKey: true, altKey: true, bubbles: true, cancelable: true });

    layer.body.dispatchEvent(event);
    await Promise.resolve();

    expect([event.defaultPrevented, runs]).toEqual([true, ["notes.newNote null"]]);
  });

  it("runs the window's undo provider for Ctrl+Z while it takes Undo, but not inside an element that keeps Ctrl keys, nor without a provider", async () => {
    const service = start("win32");
    service.setCommands([]);
    let reach: () => void = () => undefined;
    const reached = new Promise<void>(resolve => {
      reach = resolve;
    });
    const outsideKeeper = document.createElement("div");
    outsideKeeper.setAttribute("data-nol-keeps-ctrl-keys", String.empty);
    document.body.append(outsideKeeper);
    added.push(outsideKeeper);
    window.dispatchEvent(new FocusEvent("focus"));
    const undoKey: KeyboardEventInit = { key: "z", code: "KeyZ", ctrlKey: true };

    const withoutProvider = press(undoKey).defaultPrevented;
    TestBed.inject(UndoService).provide({ canUndo: () => true, undoAsync: () => Promise.resolve(reach()) });
    const inKeeper = pressIn(outsideKeeper, undoKey).defaultPrevented;
    const redo = press({ key: "y", code: "KeyY", ctrlKey: true }).defaultPrevented;
    const taken = press(undoKey).defaultPrevented;
    await reached;

    expect([withoutProvider, inKeeper, redo, taken]).toEqual([false, false, false, true]);
  });

  it("leaves Cmd+Z to the menu bar's Undo on macOS while the window's undo provider takes Undo", () => {
    const service = start("darwin");
    service.setCommands([]);
    window.dispatchEvent(new FocusEvent("focus"));
    let undone = false;
    TestBed.inject(UndoService).provide({ canUndo: () => true, undoAsync: () => Promise.resolve(void (undone = true)) });

    const pressed = press({ key: "z", code: "KeyZ", metaKey: true });

    expect([pressed.defaultPrevented, undone]).toEqual([false, false]);
  });

  it("waits for one of two second presses and consumes a miss without starting another command", async () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", "Mod+E D"), command("notes.copy", "Mod+E T")]);
    const first = (): KeyboardEvent => new KeyboardEvent("keydown", { key: "у", code: "KeyE", ctrlKey: true, cancelable: true });
    expect(service.findWindowCommand(first())).toBeNull();
    expect(service.findWindowCommands(first())).toEqual(["notes.newNote", "notes.copy"]);
    service.dispatch(first(), false);
    expect(service.shortcutHint()).toBeNull();
    service.dispatch(first(), true);
    expect(service.shortcutHint()).toBe("Ctrl+E, …");
    const miss = new KeyboardEvent("keydown", { key: "x", code: "KeyX", cancelable: true });
    service.dispatch(miss, true);
    expect([miss.defaultPrevented, service.shortcutHint(), service.shortcutAnnouncement()]).toEqual([true, null, "No command on that key."]);
    service.dispatch(first(), true);
    service.dispatch(new KeyboardEvent("keydown", { key: "е", code: "KeyT", cancelable: true }), true);
    await vi.waitFor(() => expect(runs).toEqual(["notes.copy null"]));
    expect(service.shortcutHint()).toBeNull();
  });

  it("consumes a composing second press without running its physical key", () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", "Mod+E D")]);
    for (const flags of [{ key: "d", isComposing: true }, { key: "Process" }, { key: "Dead" }, { key: "d", keyCode: 229 }]) {
      service.dispatch(new KeyboardEvent("keydown", { key: "e", code: "KeyE", ctrlKey: true }), true);
      const second = new KeyboardEvent("keydown", { code: "KeyD", cancelable: true, ...flags });
      service.dispatch(second, true);
      expect([second.defaultPrevented, service.shortcutHint(), service.shortcutAnnouncement()]).toEqual([true, null, "No command on that key."]);
    }
    expect(runs).toEqual([]);
  });

  it("leaves a composing or repeated first press alone", () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", "Mod+E D")]);
    for (const flags of [{ isComposing: true }, { repeat: true }])
      expect(service.findWindowCommands(new KeyboardEvent("keydown", { code: "KeyE", key: "e", ctrlKey: true, ...flags }))).toEqual([]);
  });

  for (const tag of ["input", "textarea", "button"] as const)
    it("protects only editable fields during a composing second key on " + tag, async () => {
      const service = start("win32");
      service.setCommands([command("notes.newNote", "Mod+E D")]);
      const field = document.createElement(tag);
      added.push(field);
      document.body.append(field);
      field.focus();
      const stroke = { code: "KeyA", key: "Process", windowsVirtualKeyCode: 229 };
      for (const readOnly of [false, true]) {
        field.toggleAttribute("readonly", readOnly);
        await userEvent.keyboard("{Control>}e{/Control}");
        expect(service.shortcutHint()).toBe("Ctrl+E, …");
        await cdp().send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...stroke });
        expect(field.hasAttribute("readonly")).toBe(readOnly || tag !== "button");
        await cdp().send("Input.dispatchKeyEvent", { type: "keyUp", ...stroke });
        expect(field.hasAttribute("readonly")).toBe(readOnly);
        expect(service.shortcutHint()).toBeNull();
      }
    });

  for (const tag of ["input", "textarea", "div"] as const)
    it("restores typing after two composing repeats of the first key in " + tag, async () => {
      const service = start("win32");
      service.setCommands([command("notes.newNote", "Mod+E D")]);
      const field = document.createElement(tag);
      if (field instanceof HTMLDivElement)
        field.contentEditable = "plaintext-only";
      added.push(field);
      document.body.append(field);
      field.focus();
      const stroke = { code: "KeyE", key: "Process", windowsVirtualKeyCode: 229 };
      await cdp().send("Input.dispatchKeyEvent", { type: "rawKeyDown", code: "KeyE", key: "e", windowsVirtualKeyCode: 69, modifiers: 2 });
      await cdp().send("Input.dispatchKeyEvent", { type: "keyUp", code: "ControlLeft", key: "Control", windowsVirtualKeyCode: 17 });
      for (let repeat = 0; repeat < 2; repeat++) {
        await cdp().send("Input.dispatchKeyEvent", { type: "rawKeyDown", autoRepeat: true, ...stroke });
        expect(field instanceof HTMLDivElement ? field.isContentEditable : !field.readOnly).toBe(false);
      }
      await cdp().send("Input.dispatchKeyEvent", { type: "keyUp", ...stroke });
      expect(service.shortcutHint()).toBe("Ctrl+E, …");
      expect(field instanceof HTMLDivElement ? field.contentEditable : field.readOnly).toBe(tag === "div" ? "plaintext-only" : false);
      await userEvent.keyboard("{Escape}x");
      expect(field instanceof HTMLDivElement ? field.textContent : field.value).toBe("x");
    });

  for (const movesFocus of [false, true])
    it("restores the editable mode after composition without stealing focus when it moves: " + movesFocus, async () => {
      const service = start("win32");
      service.setCommands([command("notes.newNote", "Mod+E D")]);
      const field = document.createElement("div");
      const other = document.createElement("button");
      added.push(field, other);
      document.body.append(field, other);
      field.contentEditable = "plaintext-only";
      field.focus();
      await userEvent.keyboard("{Control>}e{/Control}");
      const stroke = { code: "KeyD", key: "Process", windowsVirtualKeyCode: 229 };
      await cdp().send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...stroke });
      expect(field.isContentEditable).toBe(false);
      if (movesFocus)
        other.focus();
      await cdp().send("Input.dispatchKeyEvent", { type: "keyUp", ...stroke });
      expect(field.contentEditable).toBe("plaintext-only");
      expect(document.activeElement).toBe(movesFocus ? other : field);
    });

  it("captures the second press, its repeats and release before the field and cancels the next wait on a click", async () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", "Mod+E D")]);
    const field = document.createElement("input");
    added.push(field);
    document.body.append(field);
    field.focus();
    const releases: string[] = [];
    field.addEventListener("keyup", event => releases.push(event.code));

    await userEvent.keyboard("{Control>}e{/Control}");
    expect(service.shortcutHint()).toBe("Ctrl+E, …");
    await userEvent.keyboard("{x>3/}");
    expect(field.value).toBe("");
    expect(releases).not.toContain("KeyX");
    expect(service.shortcutHint()).toBeNull();
    await userEvent.keyboard("{Control>}e{/Control}");
    expect(service.shortcutHint()).toBe("Ctrl+E, …");
    await userEvent.click(field);
    expect(service.shortcutHint()).toBeNull();
    await userEvent.keyboard("x");
    expect(field.value).toBe("x");
    expect(releases).toContain("KeyX");
  });

  it("keeps waiting through modifiers and repeats and cancels on Escape or loss of focus", () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", "Mod+E D")]);
    const begin = () => service.dispatch(new KeyboardEvent("keydown", { code: "KeyE", key: "e", ctrlKey: true }), true);
    begin();
    for (const stroke of [{ key: "Shift", code: "ShiftLeft" }, { key: "e", code: "KeyE", repeat: true }]) {
      const event = new KeyboardEvent("keydown", { ...stroke, cancelable: true });
      service.dispatch(event, true);
      expect([event.defaultPrevented, service.shortcutHint()]).toEqual([true, "Ctrl+E, …"]);
    }
    service.dispatch(new KeyboardEvent("keydown", { code: "Escape", key: "Escape" }), true);
    expect([service.shortcutHint(), service.shortcutAnnouncement()]).toEqual([null, "Shortcut cancelled."]);
    begin();
    window.dispatchEvent(new FocusEvent("blur"));
    expect([service.shortcutHint(), service.shortcutAnnouncement(), runs]).toEqual([null, "Shortcut cancelled.", []]);
  });

  it("still stops agent control when the stop key reaches the window during a wait", async () => {
    const service = start("win32");
    service.setCommands([
      command("desktop.stopAgentControl", "Mod+Shift+Period"),
      command("notes.newNote", "Mod+E Mod+Shift+Period")
    ]);
    service.dispatch(new KeyboardEvent("keydown", { code: "KeyE", key: "e", ctrlKey: true }), true);
    expect(service.shortcutHint()).toBe("Ctrl+E, …");

    const stop = new KeyboardEvent("keydown", { code: "Period", key: ">", ctrlKey: true, shiftKey: true, cancelable: true });
    service.dispatch(stop, true);

    expect(stop.defaultPrevented).toBe(true);
    expect(service.shortcutHint()).toBeNull();
    await vi.waitFor(() => expect(runs).toEqual(["desktop.stopAgentControl null"]));
  });

  it("checks the binding again before running a second press and routes Close tab to the pop-up", () => {
    const service = start("win32");
    const layout = TestBed.inject(LayoutService);
    layout.setRegistry(LayoutFixture.createRegistry());
    layout.openDocument(LayoutFixture.plan);
    service.setCommands([command("notes.newNote", "Mod+E D")]);
    const begin = () => service.dispatch(new KeyboardEvent("keydown", { code: "KeyE", key: "e", ctrlKey: true }), true);
    const finish = () => service.completeShortcut(new KeyboardEvent("keydown", { code: "KeyD", key: "d" }), true);
    begin();
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value: { "notes.newNote": null, "desktop.closeTab": "Mod+E D" }, isSet: true });
    expect(finish()).toBe(true);
    expect(service.shortcutAnnouncement()).toBe("No command on that key.");
    begin();
    expect(service.shortcutHint()).toBe("Ctrl+E, …");
    expect(finish()).toBe("closePopUp");
    expect(runs).toEqual([]);
  });

  it("runs the command a key press is bound to and keeps the browser from handling it", async () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", "Mod+Alt+N")]);

    const pressed = press({ key: "n", code: "KeyN", ctrlKey: true, altKey: true });
    const other = press({ key: "n", code: "KeyN", ctrlKey: true });

    await vi.waitFor(() => expect(runs).toEqual(["notes.newNote null"]));
    expect(pressed.defaultPrevented).toBe(true);
    expect(other.defaultPrevented).toBe(false);
  });

  it("counts a person's key that runs a module's command as a press for that module, and none that a script raises", () => {
    const service = start("win32");
    service.setCommands([command("notes.paste", "Mod+Alt+V")]);
    const presses = TestBed.inject(PersonPressService);
    const key = { key: "v", code: "KeyV", ctrlKey: true, altKey: true };

    press(key);
    const raised = presses.take("notes");
    service.dispatch(new KeyboardEvent("keydown", { cancelable: true, ...key }), true);

    expect([raised, presses.take("notes")]).toEqual([false, true]);
  });

  it("offers no command and runs none for a key while the runtime starts again", async () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", "Mod+Alt+N")]);
    await vi.waitFor(() => expect(TestBed.inject(StartupService).hasStarted()).toBe(true));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    const whileStarting = [service.isEnabled("notes.newNote"), press({ key: "n", code: "KeyN", ctrlKey: true, altKey: true }).defaultPrevented];
    bridge.publishStartup({ kind: "Ready", details: [] });

    expect(whileStarting).toEqual([false, false]);
    expect(service.isEnabled("notes.newNote")).toBe(true);
    expect(runs).toEqual([]);
  });

  it("runs no command from anywhere while the runtime starts again, but keeps the edit commands", async () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", null)]);
    await vi.waitFor(() => expect(TestBed.inject(StartupService).hasStarted()).toBe(true));
    const input = document.createElement("input");
    input.value = "draft";
    document.body.append(input);
    input.focus();

    bridge.publishStartup({ kind: "Connecting", details: [] });
    const ran = await service.runAsync("notes.newNote");
    service.run("notes.newNote");
    const whileStarting = [service.isAvailable("notes.newNote"), service.isAvailable("desktop.selectAll")];
    bridge.publishStartup({ kind: "Ready", details: [] });
    input.remove();

    expect(ran).toBeNull();
    expect(whileStarting).toEqual([false, true]);
    expect([service.isAvailable("notes.newNote"), service.isAvailable("clock.tick")]).toEqual([true, false]);
    expect(runs).toEqual([]);
  });

  it("starts no command but quitting and stopping agents while the window takes no input, from a key, a menu or a notification", async () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", "Mod+Alt+Y"), command("desktop.stopAgentControl", "Mod+Alt+I")]);
    const stop = TestBed.inject(InputHoldService).listen();
    const names = ["notes.newNote", "desktop.stopAgentControl", "desktop.quit"];
    const pressAll = (): void => {
      for (const key of ["y", "i"])
        press({ key, code: `Key${key.toUpperCase()}`, ctrlKey: true, altKey: true });
    };

    bridge.holdInput(true, ["clock"]);
    pressAll();
    const byKey = runs.splice(0);
    const isEnabled = names.map(t => service.isEnabled(t));
    const byMenu = await Promise.all(names.map(t => service.runAsync(t)));
    runs.length = 0;
    bridge.holdInput(false);
    pressAll();
    stop();

    expect([byKey, isEnabled, byMenu]).toEqual([["desktop.stopAgentControl null"], [false, true, true], [null, "desktop.stopAgentControl", true]]);
    expect([runs, bridge.windowActions]).toEqual([["notes.newNote null", "desktop.stopAgentControl null"], ["Quit"]]);
  });

  it("runs a command of a module that turns off only for the code of the modules that turn off with it, and every other module's for any code", async () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", null), command("clock.tick", null)]);
    await vi.waitFor(() => expect(TestBed.inject(StartupService).hasStarted()).toBe(true));
    const stop = TestBed.inject(InputHoldService).listen();
    bridge.holdInput(true, ["notes", "tasks"]);

    const answers = await Promise.all([["notes", "notes.newNote"], ["tasks", "notes.newNote"], ["clock", "notes.newNote"], ["clock", "clock.tick"], ["notes", "clock.tick"]]
      .map(([caller, name]) => service.runEnabledAsync(caller ?? String.empty, name ?? String.empty, 1).catch((error: unknown) => error instanceof CommandNotEnabledException ? "refused" : error)));
    bridge.holdInput(false);
    stop();

    expect(answers).toEqual(["notes.newNote", "notes.newNote", "refused", "clock.tick", "clock.tick"]);
  });

  it.each([
    ["runs", "once it has left", () => undefined, ["notes.newNote null"], "Shortcut complete."],
    ["doesn't run", "when the window takes no input since", () => bridge.holdInput(true, ["clock"]), [], "No command on that key."],
    ["doesn't run", "when its module's part was replaced since", (service: CommandService) => service.setCommands([command("notes.newNote", "Mod+E D")]), [], "No command on that key."]
  ] as const)("%s a shortcut of two presses finished in full screen %s", async (_, __, change, expected, announcement) => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", "Mod+E D")]);
    const stop = TestBed.inject(InputHoldService).listen();
    await vi.waitFor(() => expect(TestBed.inject(StartupService).hasStarted()).toBe(true));
    const fullScreen = new FullScreenFixture();
    service.dispatch(new KeyboardEvent("keydown", { code: "KeyE", key: "e", ctrlKey: true }), true);
    service.completeShortcut(new KeyboardEvent("keydown", { code: "KeyD", key: "d" }), false);
    const early = [...runs];

    change(service);
    await fullScreen.endAsync();
    await new Promise(resolve => requestAnimationFrame(resolve));
    stop();

    expect([early, runs, service.shortcutAnnouncement()]).toEqual([[], expected, announcement]);
  });

  it.each([
    ["a key", (): unknown => press({ key: "y", code: "KeyY", ctrlKey: true, altKey: true })],
    ["a menu", (service: CommandService): unknown => service.run("notes.wait")],
    ["the module's own code", (service: CommandService): unknown => service.runEnabledAsync("notes", "notes.wait", null)]
  ])("counts a command from %s as running for its module until it ends", async (_, begin) => {
    const service = start("win32");
    const running = TestBed.inject(RunningCommandsService);
    let end: () => void = () => undefined;
    service.setCommands([new CommandContribution("notes.wait", "Wait", null, "Mod+Alt+Y", () => new Promise(resolve => {
      end = () => resolve(null);
    }))]);
    await vi.waitFor(() => expect(TestBed.inject(StartupService).hasStarted()).toBe(true));

    begin(service);
    const during = ["notes", "clock"].map(t => running.has(t));
    end();
    await running.settleAsync("notes");

    expect([during, running.has("notes")]).toEqual([[true, false], false]);
  });

  it("runs a command only while it is enabled for its arguments, refuses it otherwise, when asking fails or while the runtime starts again", async () => {
    const service = start("win32");
    service.setCommands([
      new CommandContribution("notes.archive", "Archive", null, null, t => {
        runs.push(`notes.archive ${JSON.stringify(t)}`);
        return Promise.resolve("archived");
      }, t => !Object.isNull(t)),
      new CommandContribution("notes.sorting", "Sorting", null, null, () => Promise.resolve(null), () => {
        throw new Error("No sorting.");
      })
    ]);
    await vi.waitFor(() => expect(TestBed.inject(StartupService).hasStarted()).toBe(true));

    const ran = await service.runEnabledAsync("notes", "notes.archive", { note: 1 });
    const refused = await service.runEnabledAsync("notes", "notes.archive", null).catch((error: unknown) => error);
    const failed = await service.runEnabledAsync("notes", "notes.sorting", null).catch((error: unknown) => error);
    bridge.publishStartup({ kind: "Connecting", details: [] });
    const whileStarting = await service.runEnabledAsync("notes", "notes.archive", { note: 2 }).catch((error: unknown) => error);
    bridge.publishStartup({ kind: "Ready", details: [] });

    expect(ran).toBe("archived");
    expect([refused, failed, whileStarting].map(u => u instanceof CommandNotEnabledException)).toEqual([true, true, true]);
    expect(runs).toEqual(["notes.archive {\"note\":1}"]);
    expect(errors.map(t => FailureFixture.of(t, Error).message)).toEqual(["No sorting."]);
  });

  it("uses Cmd for Mod on macOS", async () => {
    const service = start("darwin");
    service.setCommands([command("notes.newNote", "Mod+Alt+N")]);

    press({ key: "n", code: "KeyN", ctrlKey: true, altKey: true });
    press({ key: "n", code: "KeyN", metaKey: true, altKey: true });

    await vi.waitFor(() => expect(runs).toEqual(["notes.newNote null"]));
  });

  it("runs only the edit commands' keys while a modal dialog is open, leaving the rest to the page", async () => {
    const service = start("win32", true);
    service.setCommands([command("notes.newNote", "Mod+Alt+N")]);
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value: { "desktop.selectAll": "F7" }, isSet: true });
    const input = document.createElement("input");
    input.value = "draft";
    document.body.append(input);
    input.focus();

    const module = press({ key: "n", code: "KeyN", ctrlKey: true, altKey: true });
    const shell = press({ key: ",", code: "Comma", ctrlKey: true });
    const edit = new KeyboardEvent("keydown", { key: "F7", code: "F7", bubbles: true, cancelable: true });
    input.dispatchEvent(edit);
    input.remove();

    expect(runs).toEqual([]);
    expect([module.defaultPrevented, shell.defaultPrevented, edit.defaultPrevented]).toEqual([false, false, true]);
  });

  it("runs the keys of the module whose view a dialog shows, as in its tab, but still leaves the shell's to the page", async () => {
    const service = start("win32", true, "notes");
    service.setCommands([command("notes.newNote", "Mod+Alt+N"), command("clock.tick", "Mod+Alt+T")]);

    const module = press({ key: "n", code: "KeyN", ctrlKey: true, altKey: true });
    const other = press({ key: "t", code: "KeyT", ctrlKey: true, altKey: true });
    const closeTab = press({ key: "w", code: "KeyW", ctrlKey: true });

    await vi.waitFor(() => expect(runs).toEqual(["notes.newNote null"]));
    expect([module.defaultPrevented, other.defaultPrevented, closeTab.defaultPrevented]).toEqual([true, false, false]);
    expect(["notes.newNote", "clock.tick", "desktop.closeTab", "desktop.selectAll"].map(t => service.isHeldByDialog(t))).toEqual([false, true, true, false]);
  });

  it("leaves keys an input or editor handled, composed text and repeats alone", () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", "Mod+Alt+N")]);
    const input = document.createElement("input");
    document.body.append(input);
    input.addEventListener("keydown", t => t.preventDefault());

    input.dispatchEvent(new KeyboardEvent("keydown", { key: "n", code: "KeyN", ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
    const composing = press({ key: "n", code: "KeyN", ctrlKey: true, altKey: true, isComposing: true });
    const repeated = press({ key: "n", code: "KeyN", ctrlKey: true, altKey: true, repeat: true });
    input.remove();

    expect(runs).toEqual([]);
    expect([composing.defaultPrevented, repeated.defaultPrevented]).toEqual([false, false]);
  });

  it("runs the command bound to a key an open view's pane declares when the key is pressed in the pane's toolbar, outside its view", async () => {
    const service = start("linux");
    service.setCommands([command("notes.newNote", null)]);
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value: { "notes.newNote": "F7" }, isSet: true });
    TestBed.inject(PaneKeysService).add("1", "pages", [KeyChord.parse("F7")]);
    const group = document.body.appendChild(document.createElement("nol-tab-group"));
    added.push(group);
    group.innerHTML = "<nol-tab-slot><button id='reload'>Reload</button><div class='nol-web-view'><webview class='nol-web-view-guest'></webview></div></nol-tab-slot>";

    const pressed = pressIn(DomFixture.one(group, "#reload"), { key: "F7", code: "F7" });

    await vi.waitFor(() => expect(runs).toEqual(["notes.newNote null"]));
    expect(pressed.defaultPrevented).toBe(true);
  });

  it("applies the person's bindings as the setting changes and reports a command that fails", async () => {
    const service = start("linux");
    service.setCommands([command("notes.newNote", "Mod+Alt+N", new Error("notes.newNote failed"))]);
    const before = service.keyLabel("notes.newNote");
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value: { "notes.newNote": "F6" }, isSet: true });

    press({ key: "n", code: "KeyN", ctrlKey: true, altKey: true });
    press({ key: "F6", code: "F6" });

    await vi.waitFor(() => expect(errors.map(t => FailureFixture.of(t, Error).message)).toEqual(["notes.newNote failed"]));
    expect(runs).toEqual(["notes.newNote null"]);
    expect(service.shortcuts().keyOf("notes.newNote")?.text).toBe("F6");
    expect([before, service.keyLabel("notes.newNote"), service.bindings().has("notes.newNote")]).toEqual(["Ctrl+Alt+N", "F6", true]);
  });

  it("logs each binding it skips with its command and reason, and keeps the rest", () => {
    const service = start("linux");
    service.setCommands([command("notes.newNote", "Mod+Alt+N")]);
    TestBed.tick();
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value: { "notes.newNote": "F6", "notes": "F7", "clock.stop": 5 }, isSet: true });
    TestBed.tick();

    expect(bridge.errorsLogged).toEqual([
      [null, "The key binding of \"notes\" was skipped: it doesn't name a command as module.command."],
      [null, "The key binding of \"clock.stop\" was skipped: its key is neither text nor null."]
    ]);
    expect(service.keyLabel("notes.newNote")).toBe("F6");
  });

  it("tells the main process the window's keys with their commands, and again as a binding changes", () => {
    const service = start("linux");
    service.setCommands([command("notes.newNote", "Mod+Alt+N")]);
    TestBed.tick();
    const before = bridge.appShortcuts.at(-1);
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value: { "notes.newNote": "F6" }, isSet: true });
    TestBed.tick();
    const listed = (list: JsonObject | undefined): JsonObject[] => JsonReader.fromValue(list).readObjectArray("shortcuts").filter(t => t.readString("command") === "notes.newNote").map(t => t.toJson());

    expect(listed(before)).toEqual([{ key: "Mod+Alt+N", command: "notes.newNote", isGlobal: false }]);
    expect(listed(bridge.appShortcuts.at(-1))).toEqual([{ key: "F6", command: "notes.newNote", isGlobal: false }]);
    expect(bridge.appShortcuts.at(-1)?.["shortcuts"]).toHaveLength(service.shortcuts().pairs.length);
  });

  it("names a command's owner: the product for the shell's, the name the runtime reports for its module, or else its id", () => {
    const service = start("win32");
    ModuleStatusFixture.report(ModuleStatusFixture.create("notes", "Notes"));

    expect(["desktop.closeTab", "notes.newNote", "clock.tick"].map(t => service.ownerOf(t))).toEqual(["Noldova Desktop Sample", "Notes", "clock"]);
  });

  it("leaves the key of a disabled command to the page, and says which commands are enabled for given arguments", async () => {
    const service = start("win32");
    let isOn = false;
    service.setCommands([new CommandContribution("notes.archive", "Archive", null, "Mod+Alt+A", async () => {
      runs.push("notes.archive");
      return null;
    }, t => isOn || !Object.isNull(t))]);

    const off = press({ key: "a", code: "KeyA", ctrlKey: true, altKey: true });
    isOn = true;
    const on = press({ key: "a", code: "KeyA", ctrlKey: true, altKey: true });

    await vi.waitFor(() => expect(runs).toEqual(["notes.archive"]));
    expect([off.defaultPrevented, on.defaultPrevented]).toEqual([false, true]);
    expect([service.isEnabled("notes.archive"), service.isEnabled("notes.archive", { id: 1 })]).toEqual([true, true]);
    expect(() => service.isEnabled("notes.gone")).toThrowError(CommandNotFoundException);
  });

  it("counts a command whose enabled check throws as disabled, reports the failure and leaves its key to the page", () => {
    const service = start("linux");
    service.setCommands([new CommandContribution("notes.openNote", "Open note", null, "Mod+Alt+O", async () => {
      runs.push("notes.openNote");
      return null;
    }, () => {
      throw new Error("The arguments name no note.");
    })]);

    const pressed = press({ key: "o", code: "KeyO", ctrlKey: true, altKey: true });

    expect([service.isEnabled("notes.openNote"), pressed.defaultPrevented, runs.length]).toEqual([false, false, 0]);
    expect(errors.map(t => FailureFixture.of(t, Error).message)).toEqual(["The arguments name no note.", "The arguments name no note."]);
  });

  it("gives a command with a check its checked state as its button's pressed state, and none to a command without a check or one that isn't registered", () => {
    const service = start("win32");
    service.setCommands([
      new CommandContribution("notes.wrapLines", "Wrap lines", null, null, () => Promise.resolve(null), () => true, t => !Object.isNull(t)),
      new CommandContribution("notes.newNote", "New note", null, null, () => Promise.resolve(null))
    ]);

    expect([service.pressedOf("notes.wrapLines"), service.pressedOf("notes.wrapLines", { on: true }), service.pressedOf("notes.newNote"), service.pressedOf("notes.gone")])
      .toEqual([false, true, undefined, undefined]);
    expect(errors).toEqual([]);
  });

  it("asks a command whether it is checked, counts one with no check or whose check throws as unchecked and reports the failure", () => {
    const service = start("win32");
    service.setCommands([
      new CommandContribution("notes.wrapLines", "Wrap lines", null, null, () => Promise.resolve(null), () => true, t => !Object.isNull(t)),
      new CommandContribution("notes.newNote", "New note", null, null, () => Promise.resolve(null)),
      new CommandContribution("notes.sorting", "Sorting", null, null, () => Promise.resolve(null), () => true, () => {
        throw new Error("No sorting.");
      })
    ]);

    expect([service.isChecked("notes.wrapLines"), service.isChecked("notes.wrapLines", { on: true }), service.isChecked("notes.newNote"), service.isChecked("notes.sorting")])
      .toEqual([false, true, false, false]);
    expect(errors.map(t => FailureFixture.of(t, Error).message)).toEqual(["No sorting."]);
    expect(service.isChecked("notes.gone")).toBe(false);
    expect(errors.map(t => t instanceof CommandNotFoundException)).toEqual([false, true]);
  });

  it("labels a command's key for the platform, and has none for a command without one", () => {
    const service = start("darwin");
    service.setCommands([command("notes.newNote", "Mod+Alt+N"), command("notes.sync", null)]);

    expect([service.keyLabel("notes.newNote"), service.keyLabel("notes.sync")]).toEqual(["⌥⌘N", null]);
    expect([service.keyOf("notes.newNote"), service.keyOf("notes.sync"), service.keyOf("notes.gone")]).toStrictEqual([new CommandKey("⌥⌘N", "Alt+Meta+N"), null, null]);
    expect(service.titleOf("notes.sync")).toBe("notes.sync");
    expect(() => service.titleOf("notes.gone")).toThrowError(CommandNotFoundException);
  });

  it("leaves Mod+Shift+N to a module's command in an app that keeps one window, and gives it to New window in an app that allows many", () => {
    const oneWindow = start("linux");
    oneWindow.setCommands([command("notes.newBranch", "Mod+Shift+N")]);
    const kept = [oneWindow.keyLabel("notes.newBranch"), oneWindow.keyLabel("desktop.newWindow"), oneWindow.shortcuts().collisions.length];
    TestBed.resetTestingModule();
    const manyWindows = start("linux", false, null, true);
    manyWindows.setCommands([command("notes.newBranch", "Mod+Shift+N")]);

    expect(kept).toEqual(["Ctrl+Shift+N", null, 0]);
    expect([manyWindows.keyLabel("desktop.newWindow"), manyWindows.keyLabel("notes.newBranch")]).toEqual(["Ctrl+Shift+N", null]);
  });

  it("lists a command's default keys on the platform, the shell's own and a module's", () => {
    const service = start("darwin");
    service.setCommands([command("notes.newNote", "Mod+Alt+N"), command("notes.sync", null)]);

    expect(["desktop.nextTab", "notes.newNote", "notes.sync"].map(t => service.defaultKeysOf(t).map(u => u.text))).toEqual([["Ctrl+Tab", "Mod+Alt+ArrowRight"], ["Mod+Alt+N"], []]);
  });

  it("leaves a hidden menu group's commands registered without their default keys, unless the person gives one a key", () => {
    TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.hiddenMenuGroups, useValue: ["desktop.maximizeDock", "desktop.docks"] }] });
    const service = start("win32");
    service.setCommands([command("notes.zoom", "Mod+Shift+Quote")]);

    expect(service.commands().some(t => t.name === "desktop.maximizeDock")).toBe(true);
    expect(["desktop.maximizeDock", "desktop.toggleLeftDock", "notes.zoom"].map(t => service.isHidden(t))).toEqual([true, false, false]);
    expect([service.defaultKeysOf("desktop.maximizeDock"), service.keyLabel("desktop.maximizeDock")]).toEqual([[], null]);
    expect(service.keyLabel("notes.zoom")).toBe("Ctrl+Shift+'");
    expect(service.defaultKeysOf("desktop.toggleLeftDock").length).toBeGreaterThan(0);
  });

  it("lists every command for the shortcuts, also one that doesn't apply, but one that needs arguments only while the person has a key on it", () => {
    const run = (): Promise<null> => Promise.resolve(null);
    const never = (): boolean => false;
    const service = start("linux");
    const listed = (): readonly string[] => service.shortcutCommands().map(t => t.name).filter(t => t.startsWith("notes."));
    service.setCommands([
      new CommandContribution("notes.shareNote", "Share note", null, null, run, never, null, never),
      new CommandContribution("notes.openNote", "Open note", null, null, run, never, null, never, true)
    ]);
    const before = listed();
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value: { "notes.openNote": "F6" }, isSet: true });
    const bound = listed();
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value: { "notes.openNote": null }, isSet: true });

    expect([before, bound, listed()]).toEqual([["notes.shareNote"], ["notes.shareNote", "notes.openNote"], ["notes.shareNote"]]);
    expect(service.commands().some(t => t.name === "notes.openNote")).toBe(true);
    expect(service.shortcutCommands().some(t => t.name === "desktop.openSettings")).toBe(true);
  });

  it("runs a command by name and reports its failure", async () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", null, new Error("notes.newNote failed"))]);

    service.run("notes.newNote", { folder: "inbox" });
    service.run("notes.gone");

    await vi.waitFor(() => expect(errors.map(t => FailureFixture.of(t, Error).constructor.name).sort()).toEqual(["CommandNotFoundException", "Error"]));
    expect(runs).toEqual(["notes.newNote {\"folder\":\"inbox\"}"]);
  });

  it("reports a command that did not finish because the connection to the runtime ended as an action not confirmed, whether run by name or by its key", async () => {
    const service = start("win32");
    const disconnected = new RuntimeDisconnectedException("Noldova Desktop Sample is not connected to its runtime.");
    service.setCommands([command("notes.save", "Mod+Alt+S", new Error("The note was not saved.", { cause: disconnected }))]);

    const run = await service.runAsync("notes.save").catch((error: unknown) => error);
    press({ key: "s", code: "KeyS", ctrlKey: true, altKey: true });

    await vi.waitFor(() => expect(errors).toHaveLength(1));
    expect([run, errors[0]].map(t => [t instanceof ActionNotConfirmedException, FailureFixture.of(t, Error).message])).toEqual([
      [true, "The command notes.save did not finish because the connection to the runtime ended."],
      [true, "The command notes.save did not finish because the connection to the runtime ended."]
    ]);
  });

  it("runs a Ctrl+key command for its Ctrl+Shift+key inside an element that keeps Ctrl keys, and only there", async () => {
    const service = start("win32");
    service.setCommands([command("notes.find", "Mod+U")]);
    const input = keeper();

    const shifted = pressIn(input, { key: "U", code: "KeyU", ctrlKey: true, shiftKey: true });
    const plain = pressIn(input, { key: "u", code: "KeyU", ctrlKey: true });
    const outside = press({ key: "U", code: "KeyU", ctrlKey: true, shiftKey: true });
    const withAlt = pressIn(input, { key: "U", code: "KeyU", ctrlKey: true, shiftKey: true, altKey: true });

    await vi.waitFor(() => expect(runs).toEqual(["notes.find null", "notes.find null"]));
    expect([shifted.defaultPrevented, plain.defaultPrevented, outside.defaultPrevented, withAlt.defaultPrevented]).toEqual([true, true, false, false]);
  });

  it("runs a key's own Ctrl+Shift binding inside an element that keeps Ctrl keys", async () => {
    const service = start("linux");
    service.setCommands([command("notes.find", "Mod+U"), command("notes.findAll", "Mod+Shift+U")]);
    const input = keeper();

    const shifted = pressIn(input, { key: "U", code: "KeyU", ctrlKey: true, shiftKey: true });

    await vi.waitFor(() => expect(runs).toEqual(["notes.findAll null"]));
    expect(shifted.defaultPrevented).toBe(true);
  });

  it("runs nothing for a Ctrl+Shift+key whose own command is disabled or held by a dialog inside an element that keeps Ctrl keys, rather than its Ctrl+key command", async () => {
    const service = start("win32", true, "notes");
    const findAll = (name: string, isEnabled: boolean): CommandContribution => new CommandContribution(name, name, null, "Mod+Shift+U", async () => {
      runs.push(name);
      return null;
    }, () => isEnabled);
    const input = keeper();
    const answers: (string | null)[] = [];
    input.addEventListener("keydown", t => answers.push(service.findWindowCommand(t)));
    const shifted = (): KeyboardEvent => pressIn(input, { key: "U", code: "KeyU", ctrlKey: true, shiftKey: true });

    service.setCommands([command("notes.find", "Mod+U"), findAll("notes.findAll", false)]);
    const disabled = shifted();
    service.setCommands([command("notes.find", "Mod+U"), findAll("tasks.findAll", true)]);
    const held = shifted();
    const plain = pressIn(input, { key: "u", code: "KeyU", ctrlKey: true });

    await vi.waitFor(() => expect(runs).toEqual(["notes.find null"]));
    expect([disabled.defaultPrevented, held.defaultPrevented, plain.defaultPrevented]).toEqual([false, false, true]);
    expect(answers).toEqual([null, null, "notes.find"]);
  });

  it("leaves the editing keys to an element that keeps Ctrl keys, with or without Shift, but not to the rest of the window", () => {
    const service = start("win32");
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value: { "desktop.selectAll": "Mod+E", "desktop.redo": "Mod+Shift+R" }, isSet: true });
    const input = keeper();
    const other = document.createElement("input");
    document.body.append(other);
    added.push(other);

    input.focus();
    const inside = [
      pressIn(input, { key: "e", code: "KeyE", ctrlKey: true }),
      pressIn(input, { key: "E", code: "KeyE", ctrlKey: true, shiftKey: true }),
      pressIn(input, { key: "R", code: "KeyR", ctrlKey: true, shiftKey: true })
    ];
    other.focus();
    const outside = pressIn(other, { key: "e", code: "KeyE", ctrlKey: true });

    expect([...inside.map(t => t.defaultPrevented), outside.defaultPrevented]).toEqual([false, false, false, true]);
    expect(service.isAvailable("desktop.selectAll")).toBe(true);
  });

  it("keeps the keys as they are on macOS inside an element that keeps Ctrl keys", async () => {
    const service = start("darwin");
    service.setCommands([command("notes.find", "Mod+U")]);
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value: { "desktop.selectAll": "Mod+E" }, isSet: true });
    const input = keeper();
    input.focus();

    const ctrlShifted = pressIn(input, { key: "U", code: "KeyU", ctrlKey: true, shiftKey: true });
    const cmdShifted = pressIn(input, { key: "U", code: "KeyU", metaKey: true, shiftKey: true });
    const cmd = pressIn(input, { key: "u", code: "KeyU", metaKey: true });
    const selectAll = pressIn(input, { key: "e", code: "KeyE", metaKey: true });

    await vi.waitFor(() => expect(runs).toEqual(["notes.find null"]));
    expect([ctrlShifted.defaultPrevented, cmdShifted.defaultPrevented, cmd.defaultPrevented, selectAll.defaultPrevented]).toEqual([false, false, true, true]);
  });

  it("names the command the window would run for a key, so an element that keeps Ctrl keys can leave it only its own module's and Ctrl+Shift keys", async () => {
    const service = start("win32");
    service.setCommands([command("notes.find", "Mod+U"), command("notes.toggle", "Mod+L"), command("tasks.add", "Mod+G")]);
    TestBed.inject(LayoutService).setRegistry(LayoutFixture.createRegistry());
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value: { "notes.find": "F6", "desktop.selectAll": "Mod+E" }, isSet: true });
    const input = keeper();
    input.focus();
    const answers: (string | null)[] = [];
    input.addEventListener("keydown", t => {
      const name = service.findWindowCommand(t);
      answers.push(name);
      if (!Object.isNull(name) && !name.startsWith("notes.") && !t.shiftKey)
        t.preventDefault();
    });

    pressIn(input, { key: "F6", code: "F6" });
    pressIn(input, { key: "u", code: "KeyU", ctrlKey: true });
    pressIn(input, { key: "l", code: "KeyL", ctrlKey: true });
    pressIn(input, { key: "G", code: "KeyG", ctrlKey: true, shiftKey: true });
    pressIn(input, { key: "g", code: "KeyG", ctrlKey: true });
    pressIn(input, { key: "b", code: "KeyB", ctrlKey: true });
    pressIn(input, { key: "e", code: "KeyE", ctrlKey: true });
    pressIn(input, { key: "x", code: "KeyX", ctrlKey: true });
    pressIn(input, { key: "l", code: "KeyL", ctrlKey: true, isComposing: true });

    expect(answers).toEqual(["notes.find", null, "notes.toggle", "tasks.add", "tasks.add", "desktop.toggleLeftDock", null, null, null]);
    await vi.waitFor(() => expect(runs).toEqual(["notes.find null", "notes.toggle null", "tasks.add null"]));
  });

  it("runs a module's own F6 and Shift+F6 while its part has the focus, moves through the regions with them elsewhere, Shift+F6 among them in a part that binds only F6, and with Ctrl+F6 and Ctrl+Shift+F6 from anywhere on Windows", async () => {
    const moves: number[] = [];
    TestBed.overrideProvider(RegionFocusService, { useValue: { hasStops: () => true, move: (step: number) => moves.push(step) } });
    const service = start("win32");
    service.setCommands([command("files.move", "F6"), command("files.copy", "Shift+F6"), command("viewer.open", "F6")]);
    const part = (owner: string): HTMLInputElement => {
      const element = document.createElement("div");
      element.setAttribute("data-part-owner", owner);
      const input = document.createElement("input");
      element.append(input);
      document.body.append(element);
      added.push(element);
      return input;
    };
    const filesPart = part("files");
    const notes = part("notes");
    const viewer = part("viewer");
    const f6 = { key: "F6", code: "F6" };

    const own = [pressIn(filesPart, f6), pressIn(filesPart, { ...f6, shiftKey: true })];
    await vi.waitFor(() => expect(runs).toEqual(["files.move null", "files.copy null"]));
    const regions = [pressIn(filesPart, { ...f6, ctrlKey: true }), pressIn(filesPart, { ...f6, ctrlKey: true, shiftKey: true }), pressIn(notes, f6), press({ ...f6, shiftKey: true }), pressIn(viewer, { ...f6, shiftKey: true })];
    await vi.waitFor(() => expect(moves).toEqual([1, -1, 1, -1, -1]));

    expect([...own, ...regions].map(t => t.defaultPrevented)).toEqual([true, true, true, true, true, true, true]);
    expect(runs).toEqual(["files.move null", "files.copy null"]);
    const names: (string | null)[] = [];
    const ask = (event: KeyboardEvent): void => {
      names.push(service.findWindowCommand(event));
      event.preventDefault();
    };
    filesPart.addEventListener("keydown", ask);
    pressIn(filesPart, f6);
    pressIn(filesPart, { ...f6, ctrlKey: true });
    filesPart.removeEventListener("keydown", ask);
    expect([names, runs.length, moves.length]).toEqual([["files.move", "desktop.focusNextRegion"], 2, 5]);
  });

  it("stops listening when the window closes", () => {
    const service = start("win32");
    service.setCommands([command("notes.newNote", "Mod+Alt+N")]);

    TestBed.resetTestingModule();
    const event = press({ key: "n", code: "KeyN", ctrlKey: true, altKey: true });

    expect(event.defaultPrevented).toBe(false);
  });
});
