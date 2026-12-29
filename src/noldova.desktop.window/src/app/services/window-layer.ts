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
  private readonly holds: Set<WindowLayerHold> = new Set<WindowLayerHold>();
  private readonly resized: () => void = () => this.place();
  private content: LayerDocument | null = null;
  private hasOpened: boolean = false;
  private isTelling: boolean = false;
  private told: string | null = null;

  public constructor(page: Document, bridge: PreloadBridgeService, name: string, opened: (layer: Document) => void) {
    this.page = page;
    this.bridge = bridge;
    this.name = name;
    this.opened = opened;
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
    window.addEventListener(Resources.resizeEvent, this.resized);
    void this.content.loadAsync();
  }

  public show(place: DOMRectReadOnly, takesFocus: boolean): IOverlayLayerHold | null {
    const content = this.content;
    if (content?.isReady !== true)
      return null;
    content.update();
    const hold = new WindowLayerHold(content.root, place, takesFocus, () => this.place(), t => {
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
    const places = [...this.holds].map(t => t.place);
    const left = Math.max(0, Math.floor(Math.min(...places.map(t => t.left))) - Resources.layerShadowRoom);
    const top = Math.max(0, Math.floor(Math.min(...places.map(t => t.top))) - Resources.layerShadowRoom);
    const right = Math.min(window.innerWidth, Math.ceil(Math.max(...places.map(t => t.right))) + Resources.layerShadowRoom);
    const bottom = Math.min(window.innerHeight, Math.ceil(Math.max(...places.map(t => t.bottom))) + Resources.layerShadowRoom);
    return new DOMRectReadOnly(left, top, right - left, bottom - top);
  }
}
