/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class WebViewFileRequest {
  public readonly accept: string;
  public readonly isMultiple: boolean;
  public readonly isFolder: boolean;
  public readonly site: string;
  public readonly isSavedPage: boolean;

  public constructor(accept: string, isMultiple: boolean, isFolder: boolean, site: string, isSavedPage: boolean = false) {
    this.accept = accept;
    this.isMultiple = isMultiple;
    this.isFolder = isFolder;
    this.site = site;
    this.isSavedPage = isSavedPage;
  }

  public get extensions(): readonly string[] {
    const accepted = this.accept.split(Resources.featureSeparator).map(t => t.trim().toLowerCase()).filter(t => t.length > 0);
    const extensions = accepted.map(t => WebViewFileRequest.readExtensions(t));
    return accepted.length > Resources.acceptedTypeLimit || extensions.some(t => t.length === 0) ? [] : [...new Set(extensions.flat())];
  }

  public get lacksSite(): boolean {
    return this.isFolder && this.site.length === 0;
  }

  public asksAs(other: WebViewFileRequest): boolean {
    return this.isMultiple === other.isMultiple && this.isFolder === other.isFolder;
  }

  public static read(field: JsonReader): WebViewFileRequest {
    const origin = field.readString(Resources.originField);
    const site = origin === Resources.nullOrigin ? String.empty : WebViewFileRequest.nameSite(origin);
    return new WebViewFileRequest(field.readString(Resources.acceptField), field.readBoolean(Resources.multipleField), field.readBoolean(Resources.wantsFolderField), site);
  }

  private static nameSite(address: string): string {
    const host = URL.parse(address)?.host ?? String.empty;
    const name = host.length === 0 ? address : host;
    return name.length <= Resources.shownSiteLimit ? name : Resources.formatShortenedSite(name.slice(-Resources.shownSiteLimit));
  }

  private static readExtensions(accepted: string): readonly string[] {
    const known = Resources.acceptedTypes.get(accepted);
    if (!Object.isUndefined(known))
      return known;
    return Resources.acceptedExtensionPattern.test(accepted) ? accepted.split(Resources.extensionSeparator).slice(-1) : [];
  }
}
