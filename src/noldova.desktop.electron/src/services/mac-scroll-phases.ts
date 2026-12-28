/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { NativeAddon } from "@noldova/desktop.runtime";

import { ScrollPhase } from "../enums/scroll-phase.js";
import type { IScrollPhaseAddon } from "../interfaces/i-scroll-phase-addon.js";
import { Resources } from "../resources.js";

export class MacScrollPhases implements Disposable {
  private readonly addon: NativeAddon<IScrollPhaseAddon>;
  private readonly hear: (phase: ScrollPhase) => void;
  private isClosed: boolean = false;

  private constructor(addon: NativeAddon<IScrollPhaseAddon>, hear: (phase: ScrollPhase) => void) {
    this.addon = addon;
    this.hear = hear;
    addon.load().watchScrolls(phases => this.receive(phases));
  }

  public static open(platform: string, hear: (phase: ScrollPhase) => void, log: (text: string) => void,
    file: string = MacScrollPhases.locate(process.arch)): MacScrollPhases | null {
    if (platform !== Resources.macPlatform)
      return null;
    try {
      return new MacScrollPhases(new NativeAddon<IScrollPhaseAddon>(file, [Resources.watchScrollsFunction, Resources.closeScrollWatchFunction]), hear);
    }
    catch (error) {
      log(Resources.formatScrollPhasesNotHeard(String(error)));
      return null;
    }
  }

  public static locate(architecture: string): string {
    return fileURLToPath(new URL(Resources.formatScrollPhaseAddonUrl(Resources.macPlatform, architecture), import.meta.url));
  }

  public [Symbol.dispose](): void {
    if (this.isClosed)
      return;
    this.isClosed = true;
    this.addon.load().closeWatch();
  }

  private receive(phases: number): void {
    const phase = MacScrollPhases.read(phases);
    if (!this.isClosed && !Object.isNull(phase))
      this.hear(phase);
  }

  private static read(phases: number): ScrollPhase | null {
    if ((phases & Resources.scrollBeganBit) !== 0)
      return ScrollPhase.Begin;
    if ((phases & Resources.scrollCancelledBit) !== 0)
      return ScrollPhase.Cancel;
    if ((phases & Resources.scrollEndedBit) !== 0)
      return ScrollPhase.Lift;
    if ((phases & Resources.scrollBeganBit * Resources.scrollMomentumFactor) !== 0)
      return ScrollPhase.Coast;
    const isOver = (phases & (Resources.scrollEndedBit | Resources.scrollCancelledBit) * Resources.scrollMomentumFactor) !== 0;
    return isOver ? ScrollPhase.End : null;
  }
}
