/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import type { IOverlayLayerHold } from "@noldova/ui.components.angular";

import { Resources } from "../../resources.js";
import { LayerDocument } from "./layer-document.js";
import type { PreloadBridgeService } from "./preload-bridge.service.js";
import { WindowLayerHold } from "./window-layer-hold.js";

export class WindowLayer {
  private readonly page: Document;
  private readonly bridge: PreloadBridgeService;
  private readonly name: string;
  private readonly opened: (layer: Document) => void;
  private readonly passed: (button: number, point: DOMPointReadOnly) => void;
  private readonly holds: Set<WindowLayerHold> = new Set<WindowLayerHold>();
  private readonly resized: () => void = () => this.place();
  private content: LayerDocument | null = null;
  private hasOpened: boolean = false;
  private isTelling: boolean = false;
  private closesMenu: boolean = false;
  private origin: DOMRectReadOnly = new DOMRectReadOnly();
  private told: string | null = null;

  public constructor(page: Document, bridge: PreloadBridgeService, name: string, opened: (layer: Document) => void, passed: (button: number, point: DOMPointReadOnly) => void) {
    this.page = page;
    this.bridge = bridge;
    this.name = name;
    this.opened = opened;
    this.passed = passed;
  }

  public open(): void {
    if (this.hasOpened)
      return;
    this.hasOpened = true;
    const opened = window.open(Resources.layerAddress, this.name);
    if (Object.isNull(opened)) {
      this.bridge.logError(null, Resources.formatLayerNotOpened(this.name));
      return;
    }
    this.content = new LayerDocument(this.page, opened.document);
    this.opened(opened.document);
    opened.document.addEventListener(Resources.pointerDownEvent, () => {
      this.closesMenu = this.hasKeyboard;
      this.origin = this.content?.root.getBoundingClientRect() ?? this.origin;
    }, true);
    opened.document.addEventListener(Resources.mouseDownEvent, t => this.passPress(t, opened.document), true);
    window.addEventListener(Resources.resizeEvent, this.resized);
    void this.content.loadAsync();
  }

  public show(place: DOMRectReadOnly, takesFocus: boolean, from: DOMRectReadOnly | null): IOverlayLayerHold | null {
    const content = this.content;
    if (content?.isReady !== true)
      return null;
    content.update();
    const hold = new WindowLayerHold(content.root, place, takesFocus, from, () => this.place(), t => {
      this.holds.delete(t);
      this.place();
    });
    this.holds.add(hold);
    this.place();
    return hold;
  }

  public close(): void {
    window.removeEventListener(Resources.resizeEvent, this.resized);
    this.content?.close();
  }

  private passPress(event: MouseEvent, layer: Document): void {
    if (!event.isTrusted || event.button > Resources.secondaryButton)
      return;
    const isPassed = !this.closesMenu && (event.target === layer.documentElement || event.target === layer.body || event.target === this.content?.root);
    if (isPassed)
      this.passed(event.button, new DOMPointReadOnly(event.clientX - this.origin.left, event.clientY - this.origin.top));
    const held = [event.shiftKey, event.ctrlKey, event.altKey, event.metaKey];
    this.bridge.passLayerPress(this.name, { [Resources.isPassedField]: isPassed, [Resources.pressModifiersField]: Resources.pressModifiers.filter((_, index) => held[index]) });
  }

  private place(): void {
    if (!this.isTelling) {
      this.isTelling = true;
      queueMicrotask(() => this.tell());
    }
    if (this.holds.size === 0)
      return;
    const { x, y } = this.bounds;
    this.content?.place(x, y, window.innerWidth, window.innerHeight);
  }

  private tell(): void {
    this.isTelling = false;
    const { x, y, width, height } = this.bounds;
    const place: JsonObject | null = this.holds.size === 0 ? null : {
      [Resources.xField]: x,
      [Resources.yField]: y,
      [Resources.widthField]: width,
      [Resources.heightField]: height,
      [Resources.hasKeyboardField]: this.hasKeyboard
    };
    const text = JSON.stringify(place);
    if (text === this.told)
      return;
    this.told = text;
    this.bridge.placeLayer(this.name, place);
  }

  private get hasKeyboard(): boolean {
    return [...this.holds].some(t => t.takesFocus);
  }

  private get bounds(): DOMRectReadOnly {
    if (this.hasKeyboard)
      return new DOMRectReadOnly(0, 0, window.innerWidth, window.innerHeight);
    const boxes = [...this.holds].map(t => t.boxWith(Resources.layerShadowRoom));
    const left = Math.max(0, Math.min(...boxes.map(t => t.left)));
    const top = Math.max(0, Math.min(...boxes.map(t => t.top)));
    const right = Math.min(window.innerWidth, Math.max(...boxes.map(t => t.right)));
    const bottom = Math.min(window.innerHeight, Math.max(...boxes.map(t => t.bottom)));
    return new DOMRectReadOnly(left, top, right - left, bottom - top);
  }
}
