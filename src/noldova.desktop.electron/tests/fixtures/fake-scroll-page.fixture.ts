/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createContext, runInContext } from "node:vm";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { Resources } from "../../src/resources.js";
import { FakeScrollElement } from "./fake-scroll-element.fixture.js";
import { FakeScrollRoot } from "./fake-scroll-root.fixture.js";

export class FakeScrollPage {
  private readonly listeners: Map<string, (event: object) => void> = new Map();
  private readonly document: object;
  private readonly page: object;
  private time: number = 0;
  private noteView: () => void = () => undefined;

  public readonly told: string[] = [];
  public readonly view = {
    scale: 1, offsetLeft: 0,
    addEventListener: (_type: string, listener: () => void) => {
      this.noteView = listener;
    }
  };

  public constructor(scrollingElement: FakeScrollElement | null = null, isInner: boolean = false) {
    this.document = { scrollingElement, body: null };
    this.page = createContext({
      addEventListener: (type: string, listener: (event: object) => void) => this.listeners.set(type, listener),
      Date: { now: () => this.time },
      document: this.document,
      Element: FakeScrollElement,
      innerWidth: 500,
      getComputedStyle: (element: unknown) => element,
      noldovaNoteHistory: (report: string) => this.told.push(report),
      parent: isInner ? "page" : "self",
      self: "self",
      setTimeout: (action: () => void) => action(),
      ShadowRoot: FakeScrollRoot,
      visualViewport: this.view
    });
    runInContext(Resources.historySwipeScript, this.page);
  }

  public get isFree(): string {
    return this.told.map(t => String(JsonReader.parse(t).readBoolean("isFree"))).join(",");
  }

  public scroll(element: FakeScrollElement, left: number, time: number): void {
    element.scrollLeft = left;
    this.time = time;
    if (element.root.listeners.length > 0)
      element.root.listeners.forEach(t => t({ target: element }));
    else
      this.listeners.get("scroll")?.({ target: Reflect.get(this.document, "scrollingElement") === element ? this.document : element });
  }

  public pan(left: number, time: number): void {
    this.view.offsetLeft = left;
    this.time = time;
    this.noteView();
  }

  public point(path: readonly object[]): void {
    this.listeners.get("pointerover")?.({ composedPath: () => path });
  }

  public wheel(path: readonly object[], deltaX: number, timeStamp: number): void {
    this.listeners.get("wheel")?.({ isTrusted: true, deltaX, deltaY: 1, timeStamp, defaultPrevented: false, composedPath: () => path });
  }

  public keeps(frame: FakeScrollElement, delta: number, since: number): unknown {
    Reflect.set(this.page, "frame", frame);
    return runInContext(`(${Resources.formatKeepsSideways(delta, since)}).call(frame)`, this.page);
  }
}
