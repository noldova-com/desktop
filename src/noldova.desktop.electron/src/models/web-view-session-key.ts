/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";

import type { WebViewPane } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";

export class WebViewSessionKey {
  public readonly window: string;
  public readonly pane: WebViewPane;
  public readonly name: string;

  public constructor(window: string, pane: WebViewPane, name: string) {
    this.window = window;
    this.pane = pane;
    this.name = name;
  }

  public get module(): string {
    return this.pane.name.owner;
  }

  public get fileName(): string {
    return `${WebViewSessionKey.formatPane(this.window, this.pane)}${WebViewSessionKey.digest(this.name)}${Resources.webViewSessionExtension}`;
  }

  public static formatModule(module: string): string {
    return `${WebViewSessionKey.digest(module)}${Resources.webViewSessionSeparator}`;
  }

  public static formatWindow(window: string): string {
    return `${WebViewSessionKey.digest(window)}${Resources.webViewSessionSeparator}`;
  }

  public static formatPane(window: string, pane: WebViewPane): string {
    const place = WebViewSessionKey.digest(JSON.stringify([pane.name.text, pane.instance]));
    return `${WebViewSessionKey.formatWindow(window)}${WebViewSessionKey.formatModule(pane.name.owner)}${place}${Resources.webViewSessionSeparator}`;
  }

  public static windowOf(fileName: string): string {
    return fileName.slice(0, fileName.indexOf(Resources.webViewSessionSeparator) + 1);
  }

  public static paneOf(fileName: string): string {
    return fileName.slice(0, fileName.lastIndexOf(Resources.webViewSessionSeparator) + 1);
  }

  private static digest(text: string): string {
    return createHash(Resources.webViewSessionDigest).update(text).digest(Resources.hexEncoding).slice(0, Resources.webViewSessionDigestLength);
  }
}
