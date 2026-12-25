/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IProgramHost } from "../interfaces/i-program-host.js";
import type { IThemeHost } from "../interfaces/i-theme-host.js";
import { Resources } from "../resources.js";
import { SessionBusWatcher } from "./session-bus-watcher.js";

export class DesktopTheme implements IThemeHost {
  private readonly theme: IThemeHost;
  private readonly isLinux: boolean;
  private readonly bus: SessionBusWatcher;
  private readonly listeners: Set<() => void> = new Set<() => void>();
  private isDesktopDark: boolean = false;
  private isReleased: boolean = false;

  public constructor(theme: IThemeHost, platform: string, programs: IProgramHost, environment: NodeJS.ProcessEnv, delayAsync: (milliseconds: number) => Promise<void>) {
    this.theme = theme;
    this.isLinux = platform === Resources.linuxPlatform;
    this.bus = new SessionBusWatcher(programs, environment, delayAsync, Resources.desktopLookMonitorArguments, Resources.desktopLookQueryArguments, t => this.hear(t));
  }

  public get themeSource(): "system" | "light" | "dark" {
    return this.theme.themeSource;
  }

  public set themeSource(source: "system" | "light" | "dark") {
    if (!this.isHidden)
      this.isDesktopDark = this.theme.shouldUseDarkColors;
    this.theme.themeSource = source;
    if (this.isHidden && !this.isReleased)
      this.bus.start();
    else
      this.bus.stop();
  }

  public get shouldUseDarkColors(): boolean {
    return this.isHidden ? this.isDesktopDark : this.theme.shouldUseDarkColors;
  }

  public get shouldUseDarkColorsForSystemIntegratedUI(): boolean {
    return this.theme.shouldUseDarkColorsForSystemIntegratedUI;
  }

  public on(event: "updated", listener: () => void): void {
    this.listeners.add(listener);
    this.theme.on(event, listener);
  }

  public off(event: "updated", listener: () => void): void {
    this.listeners.delete(listener);
    this.theme.off(event, listener);
  }

  public release(): void {
    this.isReleased = true;
    this.bus.stop();
  }

  private get isHidden(): boolean {
    return this.isLinux && this.theme.themeSource !== Resources.systemThemeSource;
  }

  private hear(answer: string | null): void {
    const isDark = answer === Resources.desktopLookDarkAnswer;
    if (Object.isNull(answer) || isDark === this.isDesktopDark)
      return;
    this.isDesktopDark = isDark;
    for (const listener of [...this.listeners])
      listener();
  }
}
