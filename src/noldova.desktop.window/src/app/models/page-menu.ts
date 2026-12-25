/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { LinkPolicy, type WebViewContextMenu, WebViewMenuAction, WebViewMenuMedia } from "@noldova/desktop.protocol";

import { PageAddress } from "../enums/page-address.js";
import type { WebViewHandle } from "./web-view-handle.js";
import { Resources } from "../../resources.js";

export class PageMenu {
  private static readonly PARTS: readonly WebViewMenuMedia[] = [WebViewMenuMedia.Image, WebViewMenuMedia.Canvas, WebViewMenuMedia.Video, WebViewMenuMedia.Audio];

  private readonly addresses: ReadonlyMap<PageAddress, string>;
  public readonly handle: WebViewHandle;
  public readonly menu: WebViewContextMenu;

  public constructor(handle: WebViewHandle, menu: WebViewContextMenu) {
    this.handle = handle;
    this.menu = menu;
    this.addresses = PageMenu.readAddresses(menu);
  }

  public offers(action: WebViewMenuAction): boolean {
    if (!this.menu.actions.includes(action) || action === WebViewMenuAction.Inspect)
      return false;
    return this.menu.isEditable || !Resources.pageFieldActions.includes(action);
  }

  public findAddress(kind: PageAddress): string | null {
    return this.addresses.get(kind) ?? null;
  }

  public toContext(): JsonObject {
    const link = this.findAddress(PageAddress.Link);
    const media = this.menu.media;
    const mediaAddress = Object.isNull(media) ? null : LinkPolicy.findAllowed(this.menu.mediaAddress);
    const page = LinkPolicy.findAllowed(this.menu.page);
    return {
      [Resources.viewArgument]: this.handle.id,
      ...Object.isNull(page) ? {} : { [Resources.pageArgument]: page },
      ...Object.isNull(link) ? {} : { [Resources.linkArgument]: link },
      ...Object.isNull(media) ? {} : { [Resources.mediaArgument]: media },
      ...Object.isNull(mediaAddress) ? {} : { [Resources.mediaAddressArgument]: mediaAddress },
      ...this.menu.selection.trim().length === 0 ? {} : { [Resources.selectionArgument]: this.menu.selection },
      [Resources.isEditableArgument]: this.menu.isEditable
    };
  }

  private static readAddresses(menu: WebViewContextMenu): ReadonlyMap<PageAddress, string> {
    const isPart = !Object.isNull(menu.media) && PageMenu.PARTS.includes(menu.media);
    const isPlain = Object.isNull(menu.link) && !isPart && !menu.isEditable && menu.selection.trim().length === 0;
    const read: readonly (readonly [PageAddress, string | null])[] = [
      [PageAddress.Link, menu.link],
      [PageAddress.Picture, menu.media === WebViewMenuMedia.Image ? menu.mediaAddress : null],
      [PageAddress.Video, menu.media === WebViewMenuMedia.Video ? menu.mediaAddress : null],
      [PageAddress.Sound, menu.media === WebViewMenuMedia.Audio ? menu.mediaAddress : null],
      [PageAddress.Page, isPlain ? menu.page : null]
    ];
    const addresses: Map<PageAddress, string> = new Map();
    for (const [kind, address] of read) {
      const allowed = LinkPolicy.findAllowed(address);
      if (!Object.isNull(allowed))
        addresses.set(kind, allowed);
    }
    return addresses;
  }
}
