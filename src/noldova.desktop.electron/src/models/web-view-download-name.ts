/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { basename, extname, parse } from "node:path";

import "@noldova/context.core";

import { Resources } from "../resources.js";

export class WebViewDownloadName {
  private readonly stem: string;
  private readonly extension: string;

  public constructor(name: string) {
    const parts = parse(name);
    const hasExtension = Buffer.byteLength(parts.ext) <= Resources.webViewDownloadExtensionLimit;
    this.stem = hasExtension ? parts.name : name;
    this.extension = hasExtension ? parts.ext : String.empty;
  }

  public get text(): string {
    return this.end(this.extension);
  }

  public static of(file: string): WebViewDownloadName {
    const name = basename(file);
    return new WebViewDownloadName(String.isNullOrWhitespace(name) ? Resources.webViewDownloadName : name);
  }

  public static ofPicture(file: string, type: string): WebViewDownloadName | null {
    const name = WebViewDownloadName.of(file).text;
    const ending = extname(name);
    const kind = type.replace(/;.*$/su, String.empty).trim().toLowerCase();
    const endings = Resources.pictureEndings.get(kind);
    const isPicture = Resources.pictureFileEndings.includes(ending.toLowerCase());
    const stem = name.slice(0, name.length - ending.length);
    if (Object.isUndefined(endings)) {
      if (!kind.startsWith(Resources.pictureTypeStart) && !Resources.untypedFileTypes.includes(kind))
        return null;
      return new WebViewDownloadName(isPicture ? name : stem);
    }
    if (endings.includes(ending.toLowerCase()))
      return new WebViewDownloadName(name);
    return new WebViewDownloadName(`${isPicture || Resources.scriptFileEndings.includes(ending.toLowerCase()) ? stem : name}${endings[0]}`);
  }

  public copy(number: number): string {
    return this.end(Resources.formatWebViewDownloadCopy(number, this.extension));
  }

  private end(text: string): string {
    const room = Resources.webViewDownloadNameLimit - Buffer.byteLength(text);
    const kept: string[] = [];
    let bytes = 0;
    for (const character of this.stem) {
      bytes += Buffer.byteLength(character);
      if (bytes > room)
        break;
      kept.push(character);
    }
    return `${kept.join(String.empty)}${text}`;
  }
}
