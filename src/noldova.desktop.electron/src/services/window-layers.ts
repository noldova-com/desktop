/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WindowOpenHandlerResponse } from "electron";

import "@noldova/context.core";
import { JsonException } from "@noldova/context.json";

import type { IElectron } from "../interfaces/i-electron.js";
import type { IMainProcessWindow } from "../interfaces/i-main-process-window.js";
import type { IWindowLayer } from "../interfaces/i-window-layer.js";
import type { IWindowLayerRequest } from "../interfaces/i-window-layer-request.js";
import { CaughtFailure } from "../models/caught-failure.js";
import { LayerPlace } from "../models/layer-place.js";
import { Resources } from "../resources.js";
import { LayerPresses } from "./layer-presses.js";
import type { SenderPolicy } from "./sender-policy.js";

export class WindowLayers {
  private readonly electron: IElectron;
  private readonly window: IMainProcessWindow;
  private readonly log: (text: string) => void;
  private readonly layers: Map<string, IWindowLayer> = new Map<string, IWindowLayer>();
  private readonly presses: Map<string, LayerPresses> = new Map<string, LayerPresses>();
  private readonly withKeyboard: Set<string> = new Set<string>();
  private readonly leaving: Set<string> = new Set<string>();
  private isFocusOwed: boolean = false;

  public constructor(electron: IElectron, window: IMainProcessWindow, policy: SenderPolicy, log: (text: string) => void) {
    this.electron = electron;
    this.window = window;
    this.log = log;
    const contents = window.webContents;
    contents.setWindowOpenHandler(t => this.open(t));
    contents.on(Resources.renderProcessGoneEvent, () => this.close());
    contents.on(Resources.didStartNavigationEvent, t => {
      if (t.isMainFrame && !t.isSameDocument && policy.isWindowUrl(t.url))
        this.close();
    });
    window.once(Resources.closedEvent, () => this.close());
    window.on(Resources.focusEvent, () => {
      if (this.isFocusOwed)
        this.passKeyboard();
    });
  }

  public place(name: unknown, place: unknown): void {
    const layer = Object.isString(name) ? this.layers.get(name) : undefined;
    if (!Object.isString(name) || Object.isUndefined(layer))
      return;
    if (Object.isNull(place)) {
      this.release(name);
      if (this.presses.get(name)?.isHeld === true)
        this.leaving.add(name);
      else
        layer.hide();
      return;
    }
    const read = this.read(place);
    if (Object.isNull(read))
      return;
    this.leaving.delete(name);
    layer.show(read.bounds);
    if (!read.hasKeyboard)
      this.release(name);
    else if (!this.withKeyboard.has(name)) {
      this.withKeyboard.add(name);
      this.passKeyboard();
    }
  }

  public passPress(name: unknown, press: unknown): void {
    const presses = Object.isString(name) ? this.presses.get(name) : undefined;
    try {
      presses?.answer(press);
    }
    catch (error) {
      this.log(Resources.formatLayerPressInvalid(this.window.id, CaughtFailure.expect(error, JsonException).message));
    }
  }

  private read(place: unknown): LayerPlace | null {
    try {
      return LayerPlace.fromJson(place);
    }
    catch (error) {
      this.log(Resources.formatLayerPlaceInvalid(this.window.id, CaughtFailure.expect(error, JsonException).message));
      return null;
    }
  }

  private open(request: IWindowLayerRequest): WindowOpenHandlerResponse {
    const { url, frameName } = request;
    if (url !== Resources.blankPage || frameName !== Resources.layerName || this.layers.has(frameName))
      return { action: Resources.denyWindowOpen };
    const layer = this.electron.createLayer(this.window);
    const presses = new LayerPresses((x, y) => layer.findUnder(x, y));
    this.layers.set(frameName, layer);
    this.presses.set(frameName, presses);
    layer.onMouse(t => {
      presses.note(t);
      if (!presses.isHeld && this.leaving.delete(frameName))
        layer.hide();
    });
    layer.onReleased(() => {
      if (this.layers.get(frameName) === layer && !this.withKeyboard.has(frameName) && !presses.hasPassedLast)
        this.passKeyboard();
    });
    return layer.opening;
  }

  private release(name: string): void {
    if (this.withKeyboard.delete(name))
      this.passKeyboard();
  }

  private passKeyboard(): void {
    this.isFocusOwed = !this.window.isFocused();
    if (this.isFocusOwed)
      return;
    const layer = [...this.layers].find(([name]) => this.withKeyboard.has(name))?.[1];
    (layer ?? this.window.webContents).focus();
  }

  private close(): void {
    for (const layer of this.layers.values())
      layer.close();
    this.layers.clear();
    this.presses.clear();
    this.withKeyboard.clear();
    this.leaving.clear();
    this.isFocusOwed = false;
  }
}
