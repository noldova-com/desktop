/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";

export class SoundStatesFixture {
  private readonly mainProcess: MainProcessFixture;
  private readonly view: string;

  private constructor(mainProcess: MainProcessFixture, view: string) {
    this.mainProcess = mainProcess;
    this.view = view;
  }

  public static async openAsync(mainProcess: MainProcessFixture, view: string): Promise<SoundStatesFixture> {
    await PageBridgeFixture.evaluateAsync(mainProcess.window, (bridge, id) => {
      const states: string[] = [];
      Reflect.set(globalThis, "soundStates", states);
      bridge.onWebViewEvent(t => {
        const event = Object(t);
        const details = Object(Reflect.get(event, "details"));
        if (Reflect.get(event, "kind") === "SoundChanged" && Reflect.get(event, "view") === id)
          states.push(`${Reflect.get(details, "isPlaying") === true ? "plays" : "rests"} ${Reflect.get(details, "isMuted") === true ? "muted" : "heard"}`);
      });
    }, view);
    return new SoundStatesFixture(mainProcess, view);
  }

  public async readAsync(): Promise<readonly string[]> {
    return await this.mainProcess.window.evaluate(() => {
      const states: unknown = Reflect.get(globalThis, "soundStates");
      return Array.isArray(states) ? states.map(String) : [];
    });
  }

  public muteAsync(isMuted: boolean): Promise<boolean> {
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, [id, isMuted]) => bridge.muteWebView("pages", id, isMuted), [this.view, isMuted] as const);
  }
}
