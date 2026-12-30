/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";

import { KnownDevice } from "../../src/models/known-device.js";
import { WindowRegistry } from "../../src/models/window-registry.js";
import { LayoutKeeper } from "../../src/services/layout-keeper.js";
import { MovingViews } from "../../src/services/moving-views.js";
import { RuntimeCaller } from "../../src/services/runtime-caller.js";
import { SenderPolicy } from "../../src/services/sender-policy.js";
import { TabMoves } from "../../src/services/tab-moves.js";
import { WebViewHistoryClears } from "../../src/services/web-view-history-clears.js";
import { FakeRuntimeConnection } from "./fake-runtime-connection.fixture.js";
import { HeldLayoutConnection } from "./held-layout-connection.fixture.js";
import { MainProcessStartFixture } from "./main-process-start.fixture.js";
import { MovingSessions } from "./moving-sessions.fixture.js";
import { MovingWindow } from "./moving-window.fixture.js";

export class MovingWindows {
  private static readonly DEVICE: string = "device-1";
  private static readonly LIMIT: number = 4;

  private readonly connection: HeldLayoutConnection = new HeldLayoutConnection();
  private readonly sessions: MovingSessions = new MovingSessions();
  private readonly registry: WindowRegistry = MovingWindows.createRegistry();
  private readonly layouts: LayoutKeeper = MovingWindows.createLayouts(this.registry, this.connection);
  private readonly moves: TabMoves;
  private readonly windows: MovingWindow[] = [];
  private readonly tabs: readonly string[];
  private readonly opensNew: boolean;
  private listed: readonly string[];

  public constructor(count: number, opensNew: boolean) {
    this.opensNew = opensNew;
    this.moves = new TabMoves({
      windows: this.registry,
      layout: this.layouts,
      sessions: this.sessions,
      clears: new WebViewHistoryClears(),
      hold: () => new MovingViews([], () => []),
      openAt: (_source, key) => {
        this.add(key, []).load();
        return true;
      },
      settleWindowsAsync: () => {
        this.listed = this.windows.map(t => t.open.key);
        return Promise.resolve();
      },
      knowsPlaces: () => false,
      log: () => undefined
    });
    for (let index = 0; index < count; index++) {
      const [key, tab] = [index === 0 ? "main" : `window-${index}`, String(index + 1)];
      this.connection.seed(MovingWindows.DEVICE, key, MovingWindow.layoutOf([tab]));
      this.sessions.add(key, tab);
      this.add(key, [tab]);
    }
    this.tabs = this.windows.flatMap(t => t.tabs);
    this.listed = this.windows.map(t => t.open.key);
  }

  public get steps(): readonly string[] {
    const places = this.windows.map((_, index) => index);
    const targets = [...places.map(t => String(t)), ...this.opensNew && this.windows.length < MovingWindows.LIMIT ? ["new"] : []];
    return [
      ...places.filter(t => this.windows[t]?.canGive === true).flatMap(t => targets.filter(u => u !== String(t)).map(u => `give ${t} ${u}`)),
      ...places.filter(t => this.windows[t]?.isOffered === true).flatMap(t => [`take ${t}`, `refuse ${t}`]),
      ...this.connection.isHolding ? ["save", "fail"] : [],
      ...places.map(t => `reload ${t}`)
    ];
  }

  public async runAsync(step: string): Promise<void> {
    const [name, place, target] = step.split(" ");
    const window = this.windows[Number(place)];
    if (name === "save" || name === "fail")
      this.connection.settle(name === "save");
    else if (name === "give")
      window?.give(this.windows[Number(target)]?.open.key ?? null);
    else if (name === "take")
      window?.take();
    else if (name === "refuse")
      window?.refuse();
    else
      window?.reload();
    await setImmediate();
  }

  public async endAsync(): Promise<void> {
    for (let step = this.nextToEnd(); step !== undefined; step = this.nextToEnd())
      await this.runAsync(step);
  }

  public describeShown(): string {
    return this.describe(this.windows.map(t => [t.open.key, t.tabs] as const));
  }

  public async describeAfterCrashAsync(): Promise<string> {
    const connection = new FakeRuntimeConnection();
    for (const [name, layout] of this.connection.states)
      connection.states.set(name, layout);
    const registry = MovingWindows.createRegistry();
    const opened = this.windows.filter(t => this.listed.includes(t.open.key));
    for (const { open } of opened)
      registry.add(open.window.webContents.id, open);
    const layouts = MovingWindows.createLayouts(registry, connection);
    return this.describe(await Promise.all(opened.map(async ({ open }) =>
      [open.key, MovingWindow.tabsOf(await layouts.readAsync(MainProcessStartFixture.trustedEvent("linux", open.window.webContents.id)))] as const)));
  }

  private nextToEnd(): string | undefined {
    return this.steps.find(t => t === "save" || t.startsWith("refuse"));
  }

  private describe(places: readonly (readonly [string, readonly string[]])[]): string {
    const problems = this.tabs.flatMap(tab => {
      const holders = places.filter(([, tabs]) => tabs.includes(tab)).map(([key]) => key);
      const [holder] = holders;
      if (holders.length !== 1 || Object.isUndefined(holder))
        return [`tab ${tab} is in ${holders.length === 0 ? "no window" : holders.join(" and ")}`];
      return this.sessions.has(holder, tab) ? [] : [`tab ${tab} is in ${holder} without its session`];
    });
    return problems.length === 0 ? "whole" : problems.join(", ");
  }

  private add(key: string, tabs: readonly string[]): MovingWindow {
    const window = new MovingWindow(this.moves, this.layouts, this.windows.length + 1, key, tabs);
    this.windows.push(window);
    this.registry.add(window.open.window.webContents.id, window.open);
    return window;
  }

  private static createRegistry(): WindowRegistry {
    return new WindowRegistry(new SenderPolicy(MainProcessStartFixture.settings("linux").windowUrl));
  }

  private static createLayouts(registry: WindowRegistry, connection: FakeRuntimeConnection): LayoutKeeper {
    const device = new KnownDevice();
    device.begin(Promise.resolve(MovingWindows.DEVICE), () => undefined);
    return new LayoutKeeper(registry, new RuntimeCaller(() => connection), device, () => undefined);
  }
}
