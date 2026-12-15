/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import {
  afterNextRender, Component, DestroyRef, type ElementRef, inject, input, type InputSignal, type Signal, signal, viewChild, type WritableSignal
} from "@angular/core";

import { QualifiedName, type WebViewDownload, WebViewDownloads, type WebViewEvent, WebViewEventKind, WebViewPane } from "@noldova/desktop.protocol";
import { type IWebViewHandle, type IWindowPartContext, WindowPartTokens } from "@noldova/desktop.window";

import { MarkComponent } from "../mark/mark.component";

@Component({
  selector: "nol-pages-page",
  templateUrl: "./page.component.html",
  styleUrl: "./page.component.css"
})
export class PageComponent {
  private static readonly PROFILE_KEY: string = "main";
  private static readonly VIEW_COUNT: number = 2;
  private static readonly SEARCHES: ReadonlyMap<string, string> = new Map([["find", "Second"], ["findLetter", "e"], ["findMissing", "Nowhere"]]);
  private static readonly CHOICES: ReadonlyMap<string, WebViewDownloads> = new Map([
    ["saving", WebViewDownloads.ToDownloads], ["asking", WebViewDownloads.Ask]
  ]);
  private static readonly KEEPING: string = "keeping";
  private static readonly STEPS: readonly string[] = ["next", "previous"];

  public readonly instance: InputSignal<string> = input.required<string>();
  public readonly title: InputSignal<string> = input.required<string>();

  protected readonly views: WritableSignal<readonly { id: string; event: string; address: string; title: string; keys: string; requests: string; zoom: string; found: string; icons: string; icon: string }[]> = signal([]);
  protected readonly downloads: WritableSignal<readonly WebViewDownload[]> = signal([]);
  protected readonly acts: WritableSignal<string> = signal(String.empty);
  protected readonly failure: WritableSignal<string> = signal(String.empty);
  protected readonly layer: WritableSignal<string> = signal("none");
  private readonly context: IWindowPartContext = inject(WindowPartTokens.context);
  private readonly content: Signal<ElementRef<HTMLElement>> = viewChild.required<ElementRef<HTMLElement>>("content");
  private readonly handles: IWebViewHandle[] = [];
  protected readonly paneName: string = "pages.page";
  private isClosed: boolean = false;

  public constructor() {
    const stop = this.context.webViews.onDownload(t => this.keep(t));
    inject(DestroyRef).onDestroy(() => {
      stop();
      this.isClosed = true;
      for (const handle of this.handles.splice(0))
        handle.close();
    });
    afterNextRender(() => {
      this.openAsync().catch((error: unknown) => this.failure.set(`The web views did not open: ${String(error)}`));
    });
  }

  protected act(id: string, action: string): void {
    this.actAsync(id, action).then(t => this.acts.update(acts => `${acts}${action} ${t} `.trimStart()))
      .catch((error: unknown) => this.failure.set(`The download failed: ${String(error)}`));
  }

  private actAsync(id: string, action: string): Promise<boolean> {
    const views = this.context.webViews;
    switch (action) {
      case "pause":
        return views.pauseDownloadAsync(id);
      case "resume":
        return views.resumeDownloadAsync(id);
      case "cancel":
        return views.cancelDownloadAsync(id);
      case "open":
        return views.openDownloadAsync(id);
      default:
        return views.showDownloadAsync(id);
    }
  }

  private keep(download: WebViewDownload): void {
    this.downloads.update(list => list.some(t => t.id === download.id) ? list.map(t => t.id === download.id ? download : t) : [...list, download]);
  }

  private async openAsync(): Promise<void> {
    for (const download of await this.context.webViews.downloadsAsync())
      this.keep(download);
    const pane = new WebViewPane(QualifiedName.parse(this.paneName), this.instance());
    for (let index = 0; index < PageComponent.VIEW_COUNT; index++) {
      const handle = await this.context.webViews.openAsync(pane, PageComponent.PROFILE_KEY, {
        name: "Pages", downloads: PageComponent.CHOICES.get(this.instance()) ?? WebViewDownloads.Refuse,
        ...this.instance() === PageComponent.KEEPING ? { sessionKey: `page-${index}` } : {}
      });
      if (this.isClosed) {
        handle.close();
        return;
      }
      this.handles.push(handle);
      handle.mount(this.content().nativeElement);
      this.views.update(t => [...t, { id: handle.id, event: String.empty, address: String.empty, title: String.empty, keys: String.empty, requests: String.empty, zoom: String.empty, found: String.empty, icons: String.empty, icon: String.empty }]);
      handle.subscribe(t => this.receive(handle.id, t));
    }
    this.handles[0]?.show();
  }

  private receive(id: string, event: WebViewEvent): void {
    const title = event.kind === WebViewEventKind.State ? String(event.details["title"]) : null;
    const shown = event.kind === WebViewEventKind.State ? String(event.details["address"]) : null;
    const key = event.kind === WebViewEventKind.Key ? String(event.details["name"]) : null;
    const address = event.kind === WebViewEventKind.NewWindowRequested ? String(event.details["address"]) : null;
    const request = Object.isNull(address) ? String.empty : `${address} ${String(event.details["hadRecentInput"])} ${String(event.details["origin"])} ${String(event.details["disposition"])} ${String(event.details["fromPress"])}\n`;
    const zoom = event.kind === WebViewEventKind.Zoom ? String(event.details["factor"]) : null;
    const image = event.kind === WebViewEventKind.Favicon ? event.details["image"] : undefined;
    const icon = Object.isUndefined(image) ? null : Object.isString(image) ? image : String.empty;
    this.views.update(list => list.map(t => t.id === id
      ? {
        ...t, event: event.kind, address: shown ?? t.address, title: title ?? t.title, keys: Object.isNull(key) ? t.keys : `${t.keys}${key} `, requests: `${t.requests}${request}`, zoom: zoom ?? t.zoom,
        icons: Object.isNull(icon) ? t.icons : `${t.icons}${icon === String.empty ? "none" : "png"} `, icon: icon ?? t.icon
      }
      : t));
    if (!Object.isNull(key) && (PageComponent.SEARCHES.has(key) || PageComponent.STEPS.includes(key)))
      this.findAsync(id, key).catch((error: unknown) => this.failure.set(`The search failed: ${String(error)}`));
    if (!Object.isNull(address))
      void this.handles[1]?.navigateAsync(address);
    if (key === "mark")
      this.markAsync(id).catch((error: unknown) => this.failure.set(`The layer failed: ${String(error)}`));
  }

  private async markAsync(id: string): Promise<void> {
    const handle = this.handles.find(t => t.id === id);
    if (Object.isUndefined(handle))
      return;
    const layer = await handle.openLayerAsync(() => Promise.resolve(MarkComponent));
    this.layer.set("open");
    await layer.closed;
    this.layer.set("closed");
  }

  private async findAsync(id: string, key: string): Promise<void> {
    const handle = this.handles.find(t => t.id === id);
    if (Object.isUndefined(handle))
      return;
    const text = PageComponent.SEARCHES.get(key);
    const found = !Object.isUndefined(text) ? await handle.findAsync(text) : key === "next" ? await handle.findNextAsync() : await handle.findPreviousAsync();
    this.views.update(list => list.map(t => t.id === id ? { ...t, found: `${found.matches} ${found.active}` } : t));
  }
}
