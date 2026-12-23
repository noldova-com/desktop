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
import { ShownView } from "./shown-view";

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
    ["saving", WebViewDownloads.ToDownloads], ["asking", WebViewDownloads.Ask], ["waiting", WebViewDownloads.ToDownloads]
  ]);
  private static readonly WAITING: string = "waiting";
  private static readonly KEEPING: string = "keeping";
  private static readonly STEPS: readonly string[] = ["next", "previous"];

  public readonly instance: InputSignal<string> = input.required<string>();
  public readonly title: InputSignal<string> = input.required<string>();

  protected readonly views: WritableSignal<readonly ShownView[]> = signal([]);
  protected readonly downloads: WritableSignal<readonly WebViewDownload[]> = signal([]);
  protected readonly acts: WritableSignal<string> = signal(String.empty);
  protected readonly failure: WritableSignal<string> = signal(String.empty);
  protected readonly layer: WritableSignal<string> = signal("none");
  protected readonly dismissals: WritableSignal<string> = signal(String.empty);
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

  protected watch(): void {
    this.handles[0]?.watchDismissal(t => this.dismissals.update(heard => `${heard}${t} `));
  }

  protected act(id: string, action: string): void {
    this.actAsync(id, action).then(t => this.acts.update(acts => `${acts}${action} ${t} `.trimStart()))
      .catch((error: unknown) => this.failure.set(`The download failed: ${String(error)}`));
  }

  protected goTo(address: string): void {
    this.handles[0]?.navigateAsync(address, { countsAsPress: true })
      .catch((error: unknown) => this.failure.set(`The address failed: ${String(error)}`));
  }

  private actAsync(id: string, action: string): Promise<boolean> {
    const views = this.context.webViews;
    switch (action) {
      case "allow":
        return views.allowDownloadAsync(id);
      case "remove":
        return this.removeAsync(id);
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

  private async removeAsync(id: string): Promise<boolean> {
    const isRemoved = await this.context.webViews.removeDownloadAsync(id);
    this.downloads.set(await this.context.webViews.downloadsAsync());
    return isRemoved;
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
        ...this.instance() === PageComponent.WAITING ? { downloadsWait: true, downloadsNeedPermit: true } : {},
        ...this.instance() === PageComponent.KEEPING ? { sessionKey: `page-${index}` } : {}
      });
      if (this.isClosed) {
        handle.close();
        return;
      }
      this.handles.push(handle);
      handle.mount(this.content().nativeElement);
      this.views.update(t => [...t, new ShownView(handle.id)]);
      handle.subscribe(t => this.receive(handle.id, t));
    }
    this.handles[0]?.show();
  }

  private receive(id: string, event: WebViewEvent): void {
    const key = event.kind === WebViewEventKind.Key ? String(event.details["name"]) : null;
    const address = event.kind === WebViewEventKind.NewWindowRequested ? String(event.details["address"]) : null;
    this.views.update(list => list.map(t => t.id === id ? t.receive(event) : t));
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
    this.views.update(list => list.map(t => t.id === id ? t.find(`${found.matches} ${found.active}`) : t));
  }
}
