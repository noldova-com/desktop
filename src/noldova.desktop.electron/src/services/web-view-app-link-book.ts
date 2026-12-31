/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { WebViewPermissionSetting, type WebViewSiteApp } from "@noldova/desktop.protocol";

import { WebViewAppChoice } from "../models/web-view-app-choice.js";
import type { WebViewApp } from "../models/web-view-app.js";
import { Resources } from "../resources.js";
import { WebViewChoiceFile } from "./web-view-choice-file.js";

export class WebViewAppLinkBook {
  private readonly file: WebViewChoiceFile<WebViewAppChoice>;

  public constructor(folder: string | null, module: string, log: (text: string) => void) {
    this.file = new WebViewChoiceFile(folder, Resources.webViewAppLinksFile, Resources.appLinksField, (value, path) => WebViewAppChoice.fromJson(value, path), t => t.toJson(),
      t => WebViewAppLinkBook.format(t.choice.origin, t.choice.scheme), t => t.isKept, t => log(Resources.formatWebViewAppLinksUnread(module, t)),
      t => log(Resources.formatWebViewAppLinksUnsaved(module, t)));
  }

  public get all(): readonly WebViewSiteApp[] {
    return this.file.all.map(t => t.choice);
  }

  public loadAsync(): Promise<void> {
    return this.file.loadAsync();
  }

  public find(origin: string, scheme: string, app: WebViewApp): WebViewPermissionSetting {
    const kept = this.file.find(WebViewAppLinkBook.format(origin, scheme));
    return Object.isNull(kept) || !kept.isFor(app) ? WebViewPermissionSetting.Ask : kept.choice.setting;
  }

  public findHandler(choice: WebViewSiteApp): string | null {
    const kept = this.file.find(WebViewAppLinkBook.format(choice.origin, choice.scheme));
    return kept?.choice.app === choice.app ? kept.handler : null;
  }

  public setAsync(choice: WebViewSiteApp, handler: string | null): Promise<boolean> {
    const chosen = new WebViewAppChoice(choice, handler);
    if (choice.setting === WebViewPermissionSetting.Ask)
      return this.file.changeAsync([], [WebViewAppLinkBook.format(choice.origin, choice.scheme)]);
    return chosen.isKept ? this.file.changeAsync([chosen], []) : Promise.resolve(false);
  }

  public clearAsync(origin: string | null = null): Promise<boolean> {
    return Object.isNull(origin) ? this.file.clearAsync() : this.file.removeAsync(t => t.choice.origin === origin);
  }

  private static format(origin: string, scheme: string): string {
    return `${scheme} ${origin}`;
  }
}
