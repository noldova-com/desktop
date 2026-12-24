/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { type WebViewEvent, WebViewEventKind } from "@noldova/desktop.protocol";

export class ShownView {
  public readonly id: string;
  public readonly event: string;
  public readonly address: string;
  public readonly title: string;
  public readonly keys: string;
  public readonly requests: string;
  public readonly zoom: string;
  public readonly found: string;
  public readonly icons: string;
  public readonly icon: string;

  public constructor(id: string, event: string = String.empty, address: string = String.empty, title: string = String.empty, keys: string = String.empty,
    requests: string = String.empty, zoom: string = String.empty, found: string = String.empty, icons: string = String.empty, icon: string = String.empty) {
    this.id = id;
    this.event = event;
    this.address = address;
    this.title = title;
    this.keys = keys;
    this.requests = requests;
    this.zoom = zoom;
    this.found = found;
    this.icons = icons;
    this.icon = icon;
  }

  public receive(event: WebViewEvent): ShownView {
    const { kind, details } = event;
    const isState = kind === WebViewEventKind.State;
    const image = kind === WebViewEventKind.Favicon ? details["image"] : undefined;
    const icon = Object.isUndefined(image) ? null : Object.isString(image) ? image : String.empty;
    const request = kind === WebViewEventKind.NewWindowRequested
      ? `${String(details["address"])} ${String(details["hadRecentInput"])} ${String(details["origin"])} ${String(details["disposition"])} ${String(details["fromPress"])}\n`
      : kind === WebViewEventKind.PopUpRefused ? `${kind} ${String(details["origin"])}\n` : String.empty;
    return new ShownView(this.id, kind, isState ? String(details["address"]) : this.address, isState ? String(details["title"]) : this.title,
      kind === WebViewEventKind.Key ? `${this.keys}${String(details["name"])} ` : this.keys, `${this.requests}${request}`,
      kind === WebViewEventKind.Zoom ? String(details["factor"]) : this.zoom, this.found,
      Object.isNull(icon) ? this.icons : `${this.icons}${icon === String.empty ? "none" : "png"} `, icon ?? this.icon);
  }

  public find(found: string): ShownView {
    return new ShownView(this.id, this.event, this.address, this.title, this.keys, this.requests, this.zoom, found, this.icons, this.icon);
  }
}
