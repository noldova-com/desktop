/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";

import type { LayoutKeeper } from "../../src/services/layout-keeper.js";
import { OpenWindow } from "../../src/services/open-window.js";
import type { TabMoves } from "../../src/services/tab-moves.js";
import { FakeCloseGuard } from "./fake-close-guard.fixture.js";
import { FakeDisplayHost } from "./fake-display-host.fixture.js";
import { FakeMainProcessLog } from "./fake-main-process-log.fixture.js";
import { FakeMainProcessWindow } from "./fake-main-process-window.fixture.js";
import { MainProcessStartFixture } from "./main-process-start.fixture.js";

export class MovingWindow {
  private readonly moves: TabMoves;
  private readonly layouts: LayoutKeeper;
  private readonly window: FakeMainProcessWindow;
  private shown: readonly string[];
  private deciding: { readonly id: string; readonly ifTaken: readonly string[]; readonly ifRefused: readonly string[] } | null = null;
  private page: number = 0;
  private isLoading: boolean = false;
  private read: number = 0;
  private given: number = 0;

  public readonly open: OpenWindow;

  public constructor(moves: TabMoves, layouts: LayoutKeeper, id: number, key: string, tabs: readonly string[]) {
    this.moves = moves;
    this.layouts = layouts;
    this.window = new FakeMainProcessWindow({}, id);
    this.open = new OpenWindow(this.window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "linux", false, key);
    this.shown = tabs;
  }

  public get tabs(): readonly string[] {
    return this.shown;
  }

  public get canGive(): boolean {
    return !this.isLoading && Object.isNull(this.deciding) && this.shown.length > 0;
  }

  public get isOffered(): boolean {
    return !this.isLoading && this.offers.length > this.read;
  }

  private get offers(): readonly unknown[] {
    return this.window.webContents.sent.filter(t => t[0] === "desktop:tabsArrived").map(t => t[1]);
  }

  private get id(): number {
    return this.window.webContents.id;
  }

  public give(window: string | null, isGroup: boolean = false): void {
    const given = isGroup ? this.shown : this.shown.slice(0, 1);
    const id = `${this.open.key} ${this.given++}`;
    const rest = this.shown.filter(t => !given.includes(t));
    this.deciding = { id, ifTaken: rest, ifRefused: this.shown };
    const moving = this.moves.moveAsync(this.open, {
      id, x: 0, y: 0, tabs: given.map(t => ({ name: "browser.page", instance: t, losses: [] })), set: null, isNewWindow: Object.isNull(window), window, layout: MovingWindow.layoutOf(given), rest: MovingWindow.layoutOf(rest)
    });
    this.settle(moving, rest, this.shown);
  }

  public take(): void {
    const arrival = this.nextOffer();
    const id = arrival.readString("id");
    const before = this.shown;
    const arriving = arrival.readObjectArray("tabs").map(t => t.readString("instance"));
    if (!Object.isNull(this.deciding) || arriving.some(t => before.includes(t))) {
      void this.moves.answerAsync(this.open, id, null);
      return;
    }
    const page = this.page;
    const after = [...before, ...arriving];
    this.deciding = { id, ifTaken: before, ifRefused: before };
    void this.moves.claimAsync(this.open, id).then(isClaimed => {
      if (page !== this.page)
        return;
      if (!isClaimed) {
        this.deciding = null;
        return;
      }
      this.shown = after;
      this.deciding = { id, ifTaken: after, ifRefused: before };
      this.settle(this.moves.answerAsync(this.open, id, MovingWindow.layoutOf(after)), after, before);
    });
  }

  public refuse(): void {
    void this.moves.answerAsync(this.open, this.nextOffer().readString("id"), null);
  }

  public load(): void {
    const page = ++this.page;
    this.isLoading = true;
    void this.layouts.readAsync(MainProcessStartFixture.trustedEvent("linux", this.id)).then(t => {
      if (page !== this.page)
        return;
      this.shown = MovingWindow.tabsOf(t);
      this.isLoading = false;
    });
  }

  public reload(): void {
    const event = MainProcessStartFixture.trustedEvent("linux", this.id);
    if (!this.isLoading)
      void (Object.isNull(this.deciding) ? this.layouts.writeAsync(event, MovingWindow.layoutOf(this.shown))
        : this.layouts.writeByDecisionAsync(event, this.moves.decisionOf(this.open, this.deciding.id), MovingWindow.layoutOf(this.deciding.ifTaken), MovingWindow.layoutOf(this.deciding.ifRefused)));
    this.moves.endPage(this.open);
    this.deciding = null;
    this.read = this.offers.length;
    this.load();
  }

  public static layoutOf(tabs: readonly string[]): JsonObject {
    return { version: 3, middle: { tabs: [...tabs] } };
  }

  public static tabsIn(layout: JsonObject): readonly string[] {
    return JsonReader.fromValue(layout).readObject("middle").readStringArray("tabs");
  }

  public static tabsOf(answer: JsonObject): readonly string[] {
    return JsonReader.fromValue(answer).readNullableObject("payload")?.readObject("middle").readStringArray("tabs") ?? [];
  }

  private settle(deciding: Promise<boolean>, ifTaken: readonly string[], ifRefused: readonly string[]): void {
    const page = this.page;
    void deciding.then(isTaken => {
      if (page !== this.page)
        return;
      this.shown = isTaken ? ifTaken : ifRefused;
      this.deciding = null;
      void this.layouts.writeAsync(MainProcessStartFixture.trustedEvent("linux", this.id), MovingWindow.layoutOf(this.shown));
    });
  }

  private nextOffer(): JsonReader {
    return JsonReader.fromValue(this.offers[this.read++]);
  }
}
