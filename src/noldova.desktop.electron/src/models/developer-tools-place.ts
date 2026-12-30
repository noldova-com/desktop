/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { WebViewToolsDock } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";
import { WindowState } from "./window-state.js";

export class DeveloperToolsPlace {
  public readonly dock: WebViewToolsDock;
  public readonly bottomShare: number;
  public readonly sideShare: number;
  public readonly window: WindowState;

  public constructor(dock: WebViewToolsDock, bottomShare: number, sideShare: number, window: WindowState) {
    this.dock = dock;
    this.bottomShare = DeveloperToolsPlace.fit(bottomShare);
    this.sideShare = DeveloperToolsPlace.fit(sideShare);
    this.window = window;
  }

  public static createDefault(): DeveloperToolsPlace {
    return new DeveloperToolsPlace(WebViewToolsDock.Bottom, Resources.developerToolsShare, Resources.developerToolsShare,
      new WindowState(null, null, Resources.developerToolsWidth, Resources.developerToolsHeight, false));
  }

  public static fromJson(value: unknown): DeveloperToolsPlace {
    const json = JsonReader.fromValue(value);
    const known = DeveloperToolsPlace.createDefault();
    const dock = json.hasField(Resources.dockField) ? DeveloperToolsPlace.readDock(json.readString(Resources.dockField)) : null;
    const readShare = (field: string, usual: number): number => json.hasField(field) ? json.readNumber(field) : usual;
    return new DeveloperToolsPlace(dock ?? known.dock, readShare(Resources.bottomShareField, known.bottomShare), readShare(Resources.sideShareField, known.sideShare),
      WindowState.fromJson(value));
  }

  public static readDock(value: unknown): WebViewToolsDock | null {
    return Object.values(WebViewToolsDock).find(t => t === value) ?? null;
  }

  public shareAt(dock: WebViewToolsDock): number {
    return dock === WebViewToolsDock.Bottom ? this.bottomShare : this.sideShare;
  }

  public withDock(dock: WebViewToolsDock): DeveloperToolsPlace {
    return new DeveloperToolsPlace(dock, this.bottomShare, this.sideShare, this.window);
  }

  public withShare(dock: WebViewToolsDock, share: number): DeveloperToolsPlace {
    return new DeveloperToolsPlace(this.dock, dock === WebViewToolsDock.Bottom ? share : this.bottomShare, dock === WebViewToolsDock.Left || dock === WebViewToolsDock.Right ? share : this.sideShare, this.window);
  }

  public withWindow(window: WindowState): DeveloperToolsPlace {
    return new DeveloperToolsPlace(this.dock, this.bottomShare, this.sideShare, window);
  }

  public toJson(): JsonObject {
    return {
      ...this.window.toJson(),
      [Resources.dockField]: this.dock,
      [Resources.bottomShareField]: this.bottomShare,
      [Resources.sideShareField]: this.sideShare
    };
  }

  private static fit(share: number): number {
    return Math.min(Math.max(share, Resources.developerToolsLeastShare), 1 - Resources.developerToolsLeastShare);
  }
}
