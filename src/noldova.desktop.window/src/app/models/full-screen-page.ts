/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../../resources.js";

export class FullScreenPage {
  public readonly view: string;
  public readonly site: string;

  public constructor(view: string, site: string) {
    this.view = view;
    this.site = site;
  }

  public static siteOf(origin: unknown): string {
    const host = Object.isString(origin) ? URL.parse(origin)?.host ?? String.empty : String.empty;
    return host.length === 0 ? Resources.fullScreenUnnamedSite : host;
  }
}
