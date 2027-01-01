/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { WebViewPermission, WebViewPermissionSetting } from "@noldova/desktop.protocol";

import { WebViewOriginCheck } from "./web-view-origin-check.js";
import type { WebViewPermissionBook } from "./web-view-permission-book.js";
import { WebViewSite } from "./web-view-site.js";
import type { WebViewSoundBook } from "./web-view-sound-book.js";

export class WebViewSoundRule {
  private readonly permissions: WebViewPermissionBook;
  private readonly book: WebViewSoundBook;

  public constructor(permissions: WebViewPermissionBook, book: WebViewSoundBook) {
    this.permissions = permissions;
    this.book = book;
  }

  public startsByItself(address: string): boolean {
    const setting = this.find(address);
    return setting === WebViewPermissionSetting.Allow || setting === WebViewPermissionSetting.Ask && this.book.has(WebViewSite.hostOf(address));
  }

  public async learnAsync(address: string): Promise<void> {
    if (this.find(address) === WebViewPermissionSetting.Ask)
      await this.book.noteAsync(WebViewSite.hostOf(address));
  }

  private find(address: string): WebViewPermissionSetting | null {
    const origin = URL.parse(address)?.origin;
    return Object.isUndefined(origin) || !WebViewOriginCheck.isSiteOrigin(origin) || !this.permissions.knows(origin, WebViewPermission.Autoplay) ? null
      : this.permissions.find(origin, WebViewPermission.Autoplay);
  }
}
