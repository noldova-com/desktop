/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT, Injectable, type Signal, type WritableSignal, inject, signal } from "@angular/core";

import "@noldova/context.core";
import { type JsonObject, JsonReader, type JsonValue } from "@noldova/context.json";
import type { WebViewContextMenu, WebViewMenuAction } from "@noldova/desktop.protocol";

import type { PageAddress } from "../enums/page-address.js";
import { MenuItem } from "../models/menu-item.js";
import { PageMenu } from "../models/page-menu.js";
import type { WebViewHandle } from "../models/web-view-handle.js";
import { Resources } from "../../resources.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class PageMenuService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly document: Document = inject(DOCUMENT);
  private readonly shownValue: WritableSignal<PageMenu | null> = signal(null);
  private openHandle: WebViewHandle | null = null;

  public readonly shown: Signal<PageMenu | null> = this.shownValue.asReadonly();

  public show(handle: WebViewHandle, menu: WebViewContextMenu): void {
    this.shownValue.set(new PageMenu(handle, menu));
  }

  public end(handle: WebViewHandle): void {
    this.shownValue.update(t => t?.handle === handle ? null : t);
  }

  public noteOpen(handle: WebViewHandle | null): void {
    this.openHandle = handle;
  }

  public isOpenOn(handle: WebViewHandle): boolean {
    return this.openHandle === handle;
  }

  public offersAction(commandArguments: JsonValue, action: WebViewMenuAction): boolean {
    return this.menuOf(commandArguments)?.offers(action) === true;
  }

  public offersAddress(commandArguments: JsonValue, kind: PageAddress): boolean {
    return !Object.isNull(this.menuOf(commandArguments)?.findAddress(kind) ?? null);
  }

  public suggestionsFor(context: JsonObject): readonly MenuItem[] {
    const suggestions = this.menuOf(context)?.menu.suggestions ?? [];
    return [
      ...suggestions.slice(0, Resources.suggestionLimit).map(t => MenuItem.ofCommand(Resources.replacePageWordCommand, { [Resources.textArgument]: t }, t)),
      MenuItem.ofCommand(Resources.addPageWordCommand)
    ];
  }

  public async actAsync(commandArguments: JsonValue, action: WebViewMenuAction): Promise<void> {
    const menu = this.take(commandArguments);
    if (Object.isNull(menu) || !menu.offers(action))
      return;
    menu.handle.guest.focus({ preventScroll: true });
    const suggestion = JsonReader.fromValue(commandArguments).readOptionalString(Resources.textArgument);
    await this.bridge.actOnWebViewMenuAsync(menu.handle.moduleId, menu.handle.id, menu.menu.number, action, suggestion);
  }

  public async copyAddressAsync(commandArguments: JsonValue, kind: PageAddress): Promise<void> {
    const address = this.take(commandArguments)?.findAddress(kind) ?? null;
    if (!Object.isNull(address))
      await this.bridge.writeTextAsync(address);
  }

  public async leaveAsync({ handle, menu }: PageMenu): Promise<void> {
    if (this.document.activeElement === handle.guest)
      await this.bridge.leaveWebViewMenuAsync(handle.moduleId, handle.id, menu.number);
  }

  private take(commandArguments: JsonValue): PageMenu | null {
    const menu = this.menuOf(commandArguments);
    if (Object.isNull(menu))
      return null;
    const reader = JsonReader.fromValue(commandArguments);
    if (!reader.hasField(Resources.menuNumberArgument) || reader.readInteger(Resources.menuNumberArgument) !== menu.menu.number)
      return null;
    this.shownValue.set(null);
    return menu;
  }

  private menuOf(commandArguments: JsonValue): PageMenu | null {
    const menu = this.shownValue();
    if (Object.isNull(menu) || Object.isNull(commandArguments) || menu.handle.isClosed)
      return null;
    return JsonReader.fromValue(commandArguments).readOptionalString(Resources.viewArgument) === menu.handle.id ? menu : null;
  }
}
