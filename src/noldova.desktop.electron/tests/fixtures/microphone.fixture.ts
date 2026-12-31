/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Response, ShellMethods } from "@noldova/desktop.protocol";

import { MicrophoneEnd } from "../../src/enums/microphone-end.js";
import { WindowRegistry } from "../../src/models/window-registry.js";
import { MicrophoneControl } from "../../src/services/microphone-control.js";
import { OpenWindow } from "../../src/services/open-window.js";
import { RuntimeCaller } from "../../src/services/runtime-caller.js";
import { SenderPolicy } from "../../src/services/sender-policy.js";
import { FakeCloseGuard } from "./fake-close-guard.fixture.js";
import { FakeDisplayHost } from "./fake-display-host.fixture.js";
import { FakeMainProcessLog } from "./fake-main-process-log.fixture.js";
import { FakeMainProcessWindow } from "./fake-main-process-window.fixture.js";
import { FakeMicrophoneHost } from "./fake-microphone-host.fixture.js";
import { FakeRuntimeConnection } from "./fake-runtime-connection.fixture.js";

export class MicrophoneFixture implements Disposable {
  public static readonly PLACE: Readonly<Record<string, number>> = { x: 100, y: 200, width: 32, height: 32 };

  public readonly host: FakeMicrophoneHost = new FakeMicrophoneHost();
  public readonly connection: FakeRuntimeConnection = new FakeRuntimeConnection();
  public readonly logs: string[] = [];
  public readonly control: MicrophoneControl;
  public current: FakeRuntimeConnection | null = this.connection;
  public isAllowed: boolean = true;
  public time: number = 0;
  private readonly windows: WindowRegistry = new WindowRegistry(new SenderPolicy("app://window/"));

  public constructor() {
    this.answer(true);
    this.control = new MicrophoneControl(this.host, this.windows, new RuntimeCaller(() => this.current), () => this.isAllowed, t => this.logs.push(t), () => this.time);
  }

  public [Symbol.dispose](): void {
    this.control.end(MicrophoneEnd.Stopped);
  }

  public open(id: number): OpenWindow {
    const window = new FakeMainProcessWindow({}, id);
    window.isShown = true;
    window.isFocusedNow = true;
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "darwin");
    this.windows.add(id, open);
    this.control.follow(open);
    this.control.tellPlace(open, MicrophoneFixture.PLACE);
    this.time += 1000;
    return open;
  }

  public answer(isTaken: boolean): void {
    this.connection.answers.set(ShellMethods.microphone.text, Response.success("r", isTaken));
  }

  public contents(open: OpenWindow): FakeMainProcessWindow["webContents"] {
    return this.window(open).webContents;
  }

  public window(open: OpenWindow): FakeMainProcessWindow {
    const { window } = open;
    if (!(window instanceof FakeMainProcessWindow))
      throw new TypeError("The window is not a fake.");
    return window;
  }

  public async pressAsync(open: OpenWindow, x: number = 110, y: number = 210): Promise<void> {
    this.contents(open).pressMouse("mouseDown", "left", x, y);
    this.contents(open).pressMouse("mouseUp", "left", x, y);
    await setImmediate();
  }

  public async listenAsync(open: OpenWindow): Promise<void> {
    await this.pressAsync(open);
    this.host.last?.onOpened();
  }

  public told(): string {
    return this.connection.payloads.map(t => {
      const json = JsonReader.fromValue(t);
      return `${json.readString("kind")} ${json.readInteger("attempt")} ${json.readInteger("window")}${json.hasField("samples") ? ` ${json.readString("samples")}` : String.empty}`;
    }).join("|");
  }

  public shown(open: OpenWindow): string {
    return this.contents(open).sent.filter(t => t[0] === "desktop:microphoneState").map(t => t[1]).join(",");
  }

  public levels(open: OpenWindow): string {
    return this.contents(open).sent.filter(t => t[0] === "desktop:microphoneLevel").map(t => Number(t[1]).toFixed(3)).join(",");
  }
}
