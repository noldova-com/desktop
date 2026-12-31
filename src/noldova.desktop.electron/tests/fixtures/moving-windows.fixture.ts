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

import { KnownDevice } from "../../src/models/known-device.js";
import { WindowRegistry } from "../../src/models/window-registry.js";
import { LayoutKeeper } from "../../src/services/layout-keeper.js";
import { MovingViews } from "../../src/services/moving-views.js";
import { RuntimeCaller } from "../../src/services/runtime-caller.js";
import { SenderPolicy } from "../../src/services/sender-policy.js";
import { TabMoves } from "../../src/services/tab-moves.js";
import { WebViewHistoryClears } from "../../src/services/web-view-history-clears.js";
import { WindowList } from "../../src/services/window-list.js";
import { FakeDeviceFileStore } from "./fake-device-file-store.fixture.js";
import { HeldLayoutConnection } from "./held-layout-connection.fixture.js";
import { MainProcessStartFixture } from "./main-process-start.fixture.js";
import { MovingSessions } from "./moving-sessions.fixture.js";
import { MovingWindow } from "./moving-window.fixture.js";

export class MovingWindows {
  private static readonly DEVICE: string = "device-1";
  private static readonly LIMIT: number = 4;

  private readonly connection: HeldLayoutConnection = new HeldLayoutConnection(() => this.end("save"));
  private readonly sessions: MovingSessions = new MovingSessions(() => this.end("sessions"));
  private readonly registry: WindowRegistry = MovingWindows.createRegistry();
  private readonly layouts: LayoutKeeper = MovingWindows.createLayouts(this.registry, this.connection);
  private readonly moves: TabMoves;
  private readonly windows: MovingWindow[] = [];
  private readonly tabs: readonly string[];
  private readonly opensNew: boolean;
  private created: number = 0;

  public readonly listStore: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly ends: string[] = [];

  private constructor(count: number, opensNew: boolean) {
    this.opensNew = opensNew;
    const list = new WindowList(this.listStore, () => undefined, true);
    this.moves = new TabMoves({
      windows: this.registry,
      layout: this.layouts,
      sessions: this.sessions,
      clears: new WebViewHistoryClears(),
      hold: () => new MovingViews([], () => []),
      openAt: (_source, key) => {
        list.add(key);
        this.add(key, []).load();
        return true;
      },
      close: key => {
        list.remove(key);
        this.close(key);
      },
      isListedAsync: async key => {
        const isListed = await list.isSavedAsync(key);
        this.end("list");
        return isListed;
      },
      knowsPlaces: () => false,
      log: () => undefined
    });
    for (let index = 0; index < count; index++) {
      const [key, tab] = [index === 0 ? "main" : `window-${index}`, String(index + 1)];
      this.connection.seed(MovingWindows.DEVICE, key, MovingWindow.layoutOf([tab]));
      this.sessions.add(key, tab);
      this.add(key, [tab]);
      list.add(key);
    }
    this.tabs = this.windows.flatMap(t => t.tabs);
    this.listStore.kept = { windows: this.windows.map(t => t.open.key) };
  }

  public static async createAsync(count: number, opensNew: boolean): Promise<MovingWindows> {
    const windows = new MovingWindows(count, opensNew);
    await setImmediate();
    return windows;
  }

  public get problems(): readonly string[] {
    return this.ends.filter(t => !t.endsWith(": whole"));
  }

  public get steps(): readonly string[] {
    const places = this.windows.map((_, index) => index);
    const targets = [...places.map(t => String(t)), ...this.opensNew && this.windows.length < MovingWindows.LIMIT ? ["new"] : []];
    return [
      ...places.filter(t => this.windows[t]?.canGive === true).flatMap(t => targets.filter(u => u !== String(t)).map(u => `give ${t} ${u}`)),
      ...places.filter(t => this.windows[t]?.isOffered === true).flatMap(t => [`take ${t}`, `refuse ${t}`]),
      ...this.connection.steps,
      ...places.map(t => `reload ${t}`)
    ];
  }

  public async runAsync(step: string): Promise<void> {
    const [name, place, target, group] = step.split(" ");
    const window = this.windows[Number(place)];
    if (["save", "fail", "answer", "lose"].includes(step))
      this.connection.run(step);
    else if (name === "give")
      window?.give(this.windows[Number(target)]?.open.key ?? null, group === "all");
    else if (name === "take")
      window?.take();
    else if (name === "refuse")
      window?.refuse();
    else if (name === "reload")
      window?.reload();
    await setImmediate();
  }

  public async endAsync(): Promise<void> {
    for (let step = this.nextToEnd(); step !== undefined; step = this.nextToEnd())
      await this.runAsync(step);
  }

  public describeTabs(): string {
    return this.windows.map((t, index) => `${index === 2 ? "new" : t.open.key}: ${t.tabs.join(" ")}`).join(", ");
  }

  public describeShown(): string {
    return this.describe(this.windows.map(t => [t.open.key, t.tabs] as const));
  }

  private nextToEnd(): string | undefined {
    return this.steps.find(t => t === "save" || t === "answer" || t.startsWith("refuse"));
  }

  private end(point: string): void {
    const listed = JsonReader.fromValue(this.listStore.kept).readStringArray("windows");
    const layouts = listed.map(t => [t, this.connection.onDisk.get(HeldLayoutConnection.nameOf(MovingWindows.DEVICE, t))] as const);
    this.ends.push(`${point}: ${this.describe(layouts.map(([key, layout]) => [key, Object.isUndefined(layout) ? [] : MovingWindow.tabsIn(layout)] as const))}`);
  }

  private close(key: string): void {
    const index = this.windows.findIndex(t => t.open.key === key);
    const [window] = this.windows.splice(index, 1);
    if (Object.isUndefined(window))
      return;
    this.registry.remove(window.open.window.webContents.id);
    void this.layouts.forgetAsync(key);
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
    const window = new MovingWindow(this.moves, this.layouts, ++this.created, key, tabs);
    this.windows.push(window);
    this.registry.add(window.open.window.webContents.id, window.open);
    return window;
  }

  private static createRegistry(): WindowRegistry {
    return new WindowRegistry(new SenderPolicy(MainProcessStartFixture.settings("linux").windowUrl));
  }

  private static createLayouts(registry: WindowRegistry, connection: HeldLayoutConnection): LayoutKeeper {
    const device = new KnownDevice();
    device.begin(Promise.resolve(MovingWindows.DEVICE), () => undefined);
    return new LayoutKeeper(registry, new RuntimeCaller(() => connection), device, () => undefined);
  }
}
