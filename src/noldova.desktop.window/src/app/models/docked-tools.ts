/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ApplicationRef, type ComponentRef, createComponent } from "@angular/core";

import "@noldova/context.core";
import { WebViewToolsDock } from "@noldova/desktop.protocol";
import { SashComponent, SashOrientation } from "@noldova/ui.components.angular";

import type { PageCoverService } from "../services/page-cover.service.js";
import type { PreloadBridgeService } from "../services/preload-bridge.service.js";
import { Resources } from "../../resources.js";
import type { WebViewHandle } from "./web-view-handle.js";

export class DockedTools {
  private readonly handle: WebViewHandle;
  private readonly bridge: PreloadBridgeService;
  private readonly cover: PageCoverService;
  private readonly sash: ComponentRef<SashComponent>;
  private readonly area: HTMLElement;
  private readonly place: HTMLElement;
  private readonly picture: HTMLImageElement;
  private readonly sizes: ResizeObserver = new ResizeObserver(() => this.update());
  private readonly unwatch: () => void;
  private readonly fail: (error: unknown) => void;
  private dock: WebViewToolsDock;
  private share: number;
  private told: string | null = null;
  private wanted: DOMRectReadOnly | null = null;
  private isAway: boolean = false;
  private pictured: string | null = null;
  private placed: string | null = null;
  private part: string | null = null;
  private hasEnded: boolean = false;
  private turn: Promise<void> = Promise.resolve();
  private isWaiting: boolean = false;
  private again: ReturnType<typeof setTimeout> | undefined;

  public constructor(handle: WebViewHandle, dock: WebViewToolsDock, share: number, application: ApplicationRef, bridge: PreloadBridgeService, cover: PageCoverService,
    fail: (error: unknown) => void) {
    this.handle = handle;
    this.dock = dock;
    this.share = share;
    this.bridge = bridge;
    this.cover = cover;
    this.fail = fail;
    const page = handle.frame.ownerDocument;
    this.area = page.createElement(Resources.divElement);
    this.area.className = Resources.toolsAreaClass;
    const line = page.createElement(Resources.divElement);
    this.place = page.createElement(Resources.divElement);
    this.picture = page.createElement("img");
    this.picture.alt = String.empty;
    this.picture.hidden = true;
    DockedTools.style(this.area, Resources.toolsAreaStyle);
    DockedTools.style(this.place, Resources.toolsPlaceStyle);
    DockedTools.style(this.picture, Resources.toolsPictureStyle);
    this.place.append(this.picture);
    this.area.append(line, this.place);
    this.sash = createComponent(SashComponent, { environmentInjector: application.injector, elementInjector: handle.injector, hostElement: line });
    this.sash.instance.resize.subscribe(t => this.resize(t));
    application.attachView(this.sash.hostView);
    this.mount();
    this.layOut();
    this.unwatch = cover.watch(() => this.update());
  }

  public mount(): void {
    const host = this.handle.frame.parentElement;
    if (Object.isNull(host) || this.area.parentElement === host)
      return;
    host.append(this.area);
    this.sizes.disconnect();
    this.sizes.observe(this.place);
    for (let around: Element | null = host; !Object.isNull(around); around = around.parentElement)
      this.sizes.observe(around);
  }

  public move(dock: WebViewToolsDock, share: number): void {
    this.dock = dock;
    this.share = share;
    this.layOut();
    this.update();
  }

  public update(): void {
    if (this.hasEnded)
      return;
    const isShown = this.handle.isShown && !this.handle.isFullScreen && this.area.isConnected;
    this.area.style.setProperty(Resources.visibilityProperty, isShown ? Resources.visibleVisibility : Resources.hiddenVisibility);
    this.wanted = isShown ? this.readPlace() : null;
    if (this.isWaiting)
      return;
    this.isWaiting = true;
    this.turn = this.turn.then(() => this.settleAsync()).catch((error: unknown) => {
      this.isWaiting = false;
      this.fail(error);
    });
  }

  public end(): void {
    if (this.hasEnded)
      return;
    this.hasEnded = true;
    clearTimeout(this.again);
    this.unwatch();
    this.sizes.disconnect();
    this.sash.destroy();
    this.area.remove();
    this.handle.frame.style.removeProperty(Resources.toolsBottomProperty);
    this.handle.frame.style.removeProperty(Resources.toolsLeftProperty);
    this.handle.frame.style.removeProperty(Resources.toolsRightProperty);
  }

  private async settleAsync(): Promise<void> {
    this.isWaiting = false;
    clearTimeout(this.again);
    const place = this.wanted;
    const isCovered = !Object.isNull(place) && this.cover.isCovered(this.area, place);
    const part = isCovered ? this.cover.findPart(this.area, place) : null;
    const size = Object.isNull(place) ? null : DockedTools.sizeOf(place);
    if (!Object.isNull(this.part) && (Object.isNull(part) || size !== this.placed || size !== this.pictured)) {
      await this.showPartAsync(null);
      this.pictured = null;
    }
    if (isCovered && size !== this.placed)
      await this.tellAsync(place, true);
    if (isCovered && (!this.isAway || size !== this.pictured))
      await this.showPictureAsync(place);
    else if (isCovered)
      this.alignPicture(place);
    this.isAway = isCovered;
    await this.tellAsync(place, isCovered);
    if (!Object.isNull(part))
      await this.showPartAsync(part);
    const isPartShown = !Object.isNull(part) && this.part !== String.empty;
    if (isCovered && size !== this.pictured && !isPartShown && !this.hasEnded)
      this.again = setTimeout(() => this.update(), Resources.toolsPictureWait);
    if (isCovered || this.picture.hidden)
      return;
    await DockedTools.framesAsync();
    this.picture.hidden = true;
  }

  private async showPictureAsync(place: DOMRectReadOnly): Promise<void> {
    const picture = await this.bridge.captureDeveloperToolsAsync(this.handle.moduleId, this.handle.id);
    this.pictured = null;
    if (String.isNullOrEmpty(picture))
      return;
    this.picture.src = picture;
    this.alignPicture(this.wanted ?? place);
    const isDecoded = await this.picture.decode().then(() => true, () => false);
    this.picture.hidden = !isDecoded;
    if (!isDecoded)
      return;
    this.pictured = DockedTools.sizeOf(place);
    await DockedTools.framesAsync();
  }

  private alignPicture(place: DOMRectReadOnly): void {
    const box = this.place.getBoundingClientRect();
    DockedTools.style(this.picture, {
      left: `${place.left - box.left}px`,
      top: `${place.top - box.top}px`,
      [Resources.widthField]: `${place.width}px`,
      [Resources.heightField]: `${place.height}px`
    });
  }

  private async tellAsync(place: DOMRectReadOnly | null, isAway: boolean): Promise<void> {
    const hasKeyboard = !this.cover.hasDialog();
    const text = JSON.stringify([place, isAway, hasKeyboard]);
    if (text === this.told || this.hasEnded)
      return;
    this.told = text;
    this.placed = Object.isNull(place) ? null : DockedTools.sizeOf(place);
    await this.bridge.placeDeveloperToolsAsync(this.handle.moduleId, this.handle.id, place, isAway, hasKeyboard);
  }

  private async showPartAsync(part: DOMRectReadOnly | null): Promise<void> {
    const text = Object.isNull(part) ? null : JSON.stringify([part, this.told]);
    if (text === this.part || this.hasEnded)
      return;
    this.part = String.empty;
    if (await this.bridge.showDeveloperToolsPartAsync(this.handle.moduleId, this.handle.id, part))
      this.part = text;
  }

  private readPlace(): DOMRectReadOnly | null {
    const box = this.place.getBoundingClientRect();
    const left = Math.ceil(box.left);
    const top = Math.ceil(box.top);
    const width = Math.floor(box.right) - left;
    const height = Math.floor(box.bottom) - top;
    return width > 0 && height > 0 ? new DOMRectReadOnly(left, top, width, height) : null;
  }

  private resize(delta: number): void {
    const length = this.length;
    if (length <= 0)
      return;
    this.share = Math.min(Math.max(this.share + (this.dock === WebViewToolsDock.Left ? delta : -delta) / length, Resources.toolsLeastShare), 1 - Resources.toolsLeastShare);
    this.layOut();
    this.update();
    this.bridge.keepDeveloperToolsShare(this.dock, this.share);
  }

  private get length(): number {
    const box = this.area.parentElement?.getBoundingClientRect();
    return (this.isAtSide ? box?.width : box?.height) ?? 0;
  }

  private get isAtSide(): boolean {
    return this.dock !== WebViewToolsDock.Bottom;
  }

  private layOut(): void {
    const size = `${this.share * 100}%`;
    const { isAtSide } = this;
    const frame = this.handle.frame.style;
    for (const [side, property] of Resources.toolsRoomProperties)
      frame.setProperty(property, this.dock === side ? size : Resources.noLength);
    DockedTools.style(this.area, !isAtSide ? Resources.toolsBottomStyle : this.dock === WebViewToolsDock.Left ? Resources.toolsLeftStyle : Resources.toolsRightStyle);
    this.area.style.setProperty(isAtSide ? Resources.widthField : Resources.heightField, size);
    this.sash.setInput("orientation", isAtSide ? SashOrientation.Vertical : SashOrientation.Horizontal);
    this.sash.setInput("label", Resources.resizeToolsLabel);
    this.sash.setInput("value", Math.round(this.dock === WebViewToolsDock.Left ? this.share * 100 : 100 - this.share * 100));
    this.sash.setInput("minimum", Resources.toolsLeastShare * 100);
    this.sash.setInput("maximum", 100 - Resources.toolsLeastShare * 100);
  }

  private static sizeOf(place: DOMRectReadOnly): string {
    return `${place.width} ${place.height}`;
  }

  private static framesAsync(): Promise<void> {
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }

  private static style(element: HTMLElement, properties: Readonly<Record<string, string>>): void {
    for (const [name, value] of Object.entries(properties))
      element.style.setProperty(name, value);
  }
}
