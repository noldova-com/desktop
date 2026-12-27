/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";

import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import type { IWindowNavigation } from "../interfaces/i-window-navigation.js";
import { SavedPageLocation } from "../models/saved-page-location.js";
import { Resources } from "../resources.js";
import { WebViewFrameValues } from "./web-view-frame-values.js";

// One instance per opening. A navigation can leave the page before Electron updates the frame's address.
export class SavedPageAccess {
  public readonly address: string;
  private readonly base: string;
  private readonly contents: number;
  private readonly requests = new Map<number, IWebViewRequest>();
  private readonly tickets = new Map<number, string>();
  private fragment: string = String.empty;
  private previous: string | null = null;
  private expectsStart: boolean = true;
  private expectsPage: boolean = true;
  private isOpen: boolean = false;

  public constructor(contents: number, name: string) {
    this.contents = contents;
    this.base = `${Resources.savedPageScheme}://${randomUUID()}/`;
    this.address = this.base + encodeURIComponent(name);
  }

  public get active(): boolean {
    return this.isOpen;
  }

  public get redirectAddress(): string {
    return this.address + this.fragment;
  }

  public newHistoryAddress(): string {
    const url = new URL(this.address);
    url.hostname = randomUUID();
    return url.href;
  }

  public expectHistory(address: string): void {
    if (this.expectsStart) {
      this.previous = SavedPageLocation.pageOf(address);
      this.fragment = SavedPageLocation.fragmentOf(address);
    }
  }

  public redirects(request: IWebViewRequest): boolean {
    if (this.expectsStart || SavedPageLocation.pageOf(request.url) !== this.previous || request.resourceType !== Resources.mainFrameResource
      || request.webContentsId !== this.contents || request.method !== Resources.getMethod)
      return false;
    this.previous = null;
    return true;
  }

  public noteStart(navigation: IWindowNavigation): void {
    if (!navigation.isMainFrame || navigation.isSameDocument)
      return;
    if (!this.expectsStart || SavedPageLocation.pageOf(navigation.url) !== (this.previous ?? this.address) || !Object.isNullOrUndefined(navigation.initiator))
      this.end();
    this.expectsStart = false;
  }

  public admit(request: IWebViewRequest): boolean {
    const page = request.resourceType === Resources.mainFrameResource;
    const own = request.webContentsId === this.contents && request.method === Resources.getMethod;
    if (page) {
      const allowed = own && this.expectsPage && !this.expectsStart && SavedPageLocation.pageOf(request.url) === this.address
        && Object.isNull(this.previous);
      this.end();
      if (!allowed)
        return false;
    }
    else if (!own || !this.isOpen || !request.url.startsWith(this.base) || !Resources.savedPageParts.includes(request.resourceType)
      || WebViewFrameValues.readOne(() => Object.isNull(request.frame?.parent) && SavedPageLocation.pageOf(request.frame?.url ?? String.empty) === this.address) !== true)
      return false;
    // Electron can end the history request and assign a new id to the redirected load.
    this.requests.set(request.id, request);
    return true;
  }

  public issue(request: IWebViewRequest): string | null {
    if (this.requests.get(request.id)?.url !== request.url || this.tickets.has(request.id))
      return null;
    const ticket = `${request.id}:${randomUUID()}`;
    this.tickets.set(request.id, ticket);
    return ticket;
  }

  public take(request: Request): IWebViewRequest | null {
    const ticket = request.headers.get(Resources.savedPageTicket);
    if (Object.isNull(ticket))
      return null;
    const id = Number.parseInt(ticket, 10);
    const admitted = this.requests.get(id);
    if (Object.isUndefined(admitted) || this.tickets.get(id) !== ticket)
      return null;
    this.finish(id);
    if (request.method !== Resources.getMethod || SavedPageLocation.pageOf(admitted.url) !== SavedPageLocation.pageOf(request.url))
      return null;
    if (admitted.resourceType === Resources.mainFrameResource)
      this.isOpen = true;
    return admitted;
  }

  public finish(id: number): void {
    this.requests.delete(id);
    this.tickets.delete(id);
  }

  public end(): void {
    this.expectsStart = false;
    this.previous = null;
    this.expectsPage = false;
    this.isOpen = false;
    this.requests.clear();
    this.tickets.clear();
  }
}
