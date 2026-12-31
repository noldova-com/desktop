/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { WebViewPermissionSetting, WebViewSiteApp } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";
import { WebViewChoiceFile } from "./web-view-choice-file.js";

export class WebViewAppLinkBook {
  private readonly file: WebViewChoiceFile<WebViewSiteApp>;

  public constructor(folder: string | null, module: string, log: (text: string) => void) {
    this.file = new WebViewChoiceFile(folder, Resources.webViewAppLinksFile, Resources.appLinksField, (value, path) => WebViewSiteApp.fromJson(value, path), t => t.toJson(),
      t => WebViewAppLinkBook.format(t.origin, t.scheme), t => log(Resources.formatWebViewAppLinksUnread(module, t)), t => log(Resources.formatWebViewAppLinksUnsaved(module, t)));
  }

  public get all(): readonly WebViewSiteApp[] {
    return this.file.all;
  }

  public loadAsync(): Promise<void> {
    return this.file.loadAsync();
  }

  public find(origin: string, scheme: string, app: string): WebViewPermissionSetting {
    const choice = this.file.find(WebViewAppLinkBook.format(origin, scheme));
    return Object.isNull(choice) || choice.app !== app ? WebViewPermissionSetting.Ask : choice.setting;
  }

  public setAsync(choice: WebViewSiteApp): Promise<boolean> {
    return choice.setting === WebViewPermissionSetting.Ask ? this.file.changeAsync([], [WebViewAppLinkBook.format(choice.origin, choice.scheme)]) : this.file.changeAsync([choice], []);
  }

  public clearAsync(origin: string | null = null): Promise<boolean> {
    return Object.isNull(origin) ? this.file.clearAsync()
      : this.file.changeAsync([], this.all.filter(t => t.origin === origin).map(t => WebViewAppLinkBook.format(t.origin, t.scheme)));
  }

  private static format(origin: string, scheme: string): string {
    return `${scheme} ${origin}`;
  }
}
