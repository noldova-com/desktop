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

import {
  QualifiedName, type WebViewDownload, WebViewDownloads, type WebViewEvent, WebViewEventKind, WebViewPane, WebViewPermissionAnswer, WebViewSitePermission, WebViewZooms
} from "@noldova/desktop.protocol";
import { type IWebViewHandle, type IWindowPartContext, WindowPartTokens } from "@noldova/desktop.window";

import { MarkComponent } from "../mark/mark.component";
import { HandedLinks } from "./handed-links";
import { ShownAppQuestion } from "./shown-app-question";
import { ShownQuestion } from "./shown-question";
import { ShownSignIn } from "./shown-sign-in";
import { ShownView } from "./shown-view";

@Component({
  selector: "nol-pages-page",
  templateUrl: "./page.component.html",
  styleUrl: "./page.component.css"
})
export class PageComponent {
  private static readonly PROFILE_KEY: string = "main";
  private static readonly VIEW_COUNT: number = 2;
  private static readonly ZOOMS: WebViewZooms = new WebViewZooms(1.25, new Map([["localhost", 1.5], ["a.localhost", 1.5]]));
  private static readonly SEARCHES: ReadonlyMap<string, string> = new Map([["find", "Second"], ["findLetter", "e"], ["findMissing", "Nowhere"]]);
  private static readonly CHOICES: ReadonlyMap<string, WebViewDownloads> = new Map([
    ["saving", WebViewDownloads.ToDownloads], ["asking", WebViewDownloads.Ask], ["waiting", WebViewDownloads.ToDownloads]
  ]);
  private static readonly WAITING: string = "waiting";
  private static readonly KEEPING: string = "keeping";
  private static readonly COPY: string = "copy";
  private static readonly INSPECTING: string = "inspecting";
  private static readonly OTHER: string = "other";
  private static readonly SOUNDING: string = "sounding-";
  private static keepingView: string | undefined = undefined;
  private static readonly STEPS: readonly string[] = ["next", "previous"];

  public readonly instance: InputSignal<string> = input.required<string>();
  public readonly title: InputSignal<string> = input.required<string>();

  protected readonly views: WritableSignal<readonly ShownView[]> = signal([]);
  protected readonly downloads: WritableSignal<readonly WebViewDownload[]> = signal([]);
  protected readonly acts: WritableSignal<string> = signal(String.empty);
  protected readonly failure: WritableSignal<string> = signal(String.empty);
  protected readonly tools: WritableSignal<string> = signal("none");
  protected readonly layer: WritableSignal<string> = signal("none");
  protected readonly questions: WritableSignal<readonly ShownQuestion[]> = signal([]);
  protected readonly appQuestions: WritableSignal<readonly ShownAppQuestion[]> = signal([]);
  protected readonly appAnswers: WritableSignal<string> = signal(String.empty);
  protected readonly signIns: WritableSignal<readonly ShownSignIn[]> = signal([]);
  protected readonly choices: WritableSignal<string> = signal(String.empty);
  protected readonly answers: readonly WebViewPermissionAnswer[] = Object.values(WebViewPermissionAnswer);
  protected readonly dismissals: WritableSignal<string> = signal(String.empty);
  protected readonly links: WritableSignal<string> = signal(String.empty);
  protected readonly linkPlace: WritableSignal<string> = signal(String.empty);
  private readonly context: IWindowPartContext = inject(WindowPartTokens.context);
  private readonly content: Signal<ElementRef<HTMLElement>> = viewChild.required<ElementRef<HTMLElement>>("content");
  private readonly handles: IWebViewHandle[] = [];
  protected readonly isInFront: Signal<boolean> = inject(WindowPartTokens.windowInFront);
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

  protected watchLinks(): void {
    this.handles[0]?.watchLink(t => this.links.update(heard => {
      const address = t?.address ?? "none";
      return heard.endsWith(`${address} `) ? heard : `${heard}${address} `;
    }));
    this.handles[0]?.watchLink(t => this.linkPlace.set(Object.isNull(t) || Object.isNull(t.pointer) ? String.empty : `${Math.round(t.pointer.x)} ${Math.round(t.pointer.y)}`));
  }

  protected act(id: string, action: string): void {
    this.actAsync(id, action).then(t => this.acts.update(acts => `${acts}${action} ${t} `.trimStart()))
      .catch((error: unknown) => this.failure.set(`The download failed: ${String(error)}`));
  }

  protected goTo(address: string): void {
    this.handles[0]?.navigateAsync(address, { countsAsPress: true, isTyped: true })
      .catch((error: unknown) => this.failure.set(`The address failed: ${String(error)}`));
  }

  protected showFirst(): void {
    this.handles[0]?.show();
  }

  protected showSecond(): void {
    this.handles[0]?.hide();
    this.handles[1]?.show();
  }

  protected openHanded(): void {
    const address = HandedLinks.take(this.instance());
    if (!Object.isNull(address))
      this.handles[0]?.navigateAsync(address, { keepsAsking: true, opensLocal: true })
        .catch((error: unknown) => this.failure.set(`The handed link failed: ${String(error)}`));
  }

  protected reply(question: string, answer: WebViewPermissionAnswer): void {
    this.replyAsync(question, answer).catch((error: unknown) => this.failure.set(`The answer failed: ${String(error)}`));
  }

  protected choose(text: string): void {
    this.chooseAsync(text).catch((error: unknown) => this.failure.set(`The choice failed: ${String(error)}`));
  }

  protected replyToLink(question: ShownAppQuestion, isOpened: boolean): void {
    this.appQuestions.update(list => list.filter(t => t !== question));
    this.replyToLinkAsync(question, isOpened).catch((error: unknown) => this.failure.set(`The answer failed: ${String(error)}`));
  }

  private async replyToLinkAsync(question: ShownAppQuestion, isOpened: boolean): Promise<void> {
    const isTaken = await this.handles.find(t => t.id === question.view)?.answerAppLinkAsync?.(question.id, isOpened);
    this.appAnswers.update(list => `${list}${question.view} ${isOpened ? "open" : "cancel"} ${isTaken} `);
  }

  protected signIn(question: ShownSignIn, name: string | null, password: string | null): void {
    this.signIns.update(list => list.filter(t => t !== question));
    this.handles.find(t => t.id === question.view)?.answerSignInAsync?.(question.id, name, password).catch((error: unknown) => this.failure.set(`The answer failed: ${String(error)}`));
  }

  private async replyAsync(question: string, answer: WebViewPermissionAnswer): Promise<void> {
    await this.handles[0]?.answerPermissionAsync(question, answer);
    this.questions.update(list => list.filter(t => t.id !== question));
    await this.readChoicesAsync();
  }

  private async chooseAsync(text: string): Promise<void> {
    const [origin, permission, setting] = text.split(" ");
    await this.context.webViews.setPermissionAsync(PageComponent.PROFILE_KEY, WebViewSitePermission.fromJson({ origin, permission, setting }));
    await this.readChoicesAsync();
  }

  private async readChoicesAsync(): Promise<void> {
    const choices = await this.context.webViews.permissionsAsync(PageComponent.PROFILE_KEY);
    this.choices.set(choices.map(t => `${t.origin} ${t.permission} ${t.setting}`).join(", "));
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
      const handle = await this.context.webViews.openAsync(pane, this.instance() === PageComponent.OTHER ? PageComponent.OTHER : PageComponent.PROFILE_KEY, {
        name: "Pages", downloads: PageComponent.CHOICES.get(this.instance()) ?? WebViewDownloads.Refuse,
        ...this.instance() === PageComponent.WAITING ? { downloadsWait: true, downloadsNeedPermit: true } : {},
        ...this.instance() === PageComponent.KEEPING || this.title() === "file:///Resume.html" ? { sessionKey: `page-${index}`, keepsClosedHistory: true } : {},
        ...this.instance() === PageComponent.COPY && index === 0 && !Object.isUndefined(PageComponent.keepingView) ? { historyOf: PageComponent.keepingView } : {},
        ...this.instance().startsWith(PageComponent.SOUNDING) && index === 0 ? { sessionKey: this.instance(), startAddress: this.title() } : {},
        developerTools: this.instance() === PageComponent.INSPECTING
      });
      if (this.isClosed) {
        handle.close();
        return;
      }
      this.handles.push(handle);
      if (this.instance() === PageComponent.KEEPING || this.title() === "file:///Resume.html")
        PageComponent.keepingView ??= handle.id;
      handle.mount(this.content().nativeElement);
      this.views.update(t => [...t, new ShownView(handle.id)]);
      handle.subscribe(t => this.receive(handle.id, t));
    }
    this.handles[0]?.show();
    await this.readChoicesAsync();
  }

  private receive(id: string, event: WebViewEvent): void {
    const key = event.kind === WebViewEventKind.Key ? String(event.details["name"]) : null;
    const address = event.kind === WebViewEventKind.NewWindowRequested ? String(event.details["address"]) : null;
    this.views.update(list => list.map(t => t.id === id ? t.receive(event) : t));
    if (event.kind === WebViewEventKind.PermissionRequested)
      this.questions.update(list => [...list, new ShownQuestion(event)]);
    if (event.kind === WebViewEventKind.AppLinkRequested)
      this.appQuestions.update(list => [...list, new ShownAppQuestion(id, event)]);
    if (event.kind === WebViewEventKind.AppLinkSettled)
      this.appQuestions.update(list => list.filter(t => t.view !== id || t.id !== event.details["id"]));
    if (event.kind === WebViewEventKind.SignInRequested)
      this.signIns.update(list => [...list, new ShownSignIn(id, event)]);
    if (event.kind === WebViewEventKind.SignInSettled)
      this.signIns.update(list => list.filter(t => t.view !== id || t.id !== event.details["id"]));
    if (event.kind === WebViewEventKind.PermissionSettled)
      this.questions.update(list => list.filter(t => t.id !== event.details["id"]));
    if (!Object.isNull(key) && (PageComponent.SEARCHES.has(key) || PageComponent.STEPS.includes(key)))
      this.findAsync(id, key).catch((error: unknown) => this.failure.set(`The search failed: ${String(error)}`));
    if (!Object.isNull(address)) {
      const { origin, form, fromLink, linkPress } = event.details;
      void this.handles[1]?.navigateAsync(address, {
        pageOrigin: Object.isString(origin) ? origin : null,
        ...Object.isString(form) ? { form } : {},
        ...fromLink === true && Object.isString(linkPress) ? { countsAsPress: true, linkPress } : {}
      });
    }
    if (event.kind === WebViewEventKind.History)
      this.moveAsync(id, String(event.details["action"])).catch((error: unknown) => this.failure.set(`The move failed: ${String(error)}`));
    if (key === "zooms")
      Promise.all(this.handles.map(t => t.setZoomsAsync(PageComponent.ZOOMS))).then(() => this.layer.set("zooms"), (error: unknown) => this.failure.set(`The zooms failed: ${String(error)}`));
    if (key === "actualSize")
      Promise.all(this.handles.map(t => t.setZoomAsync(1))).catch((error: unknown) => this.failure.set(`The zoom failed: ${String(error)}`));
    if (key === "tools")
      this.toggleToolsAsync(id).catch((error: unknown) => this.failure.set(`The developer tools failed: ${String(error)}`));
    if (key === "mark")
      this.markAsync(id).catch((error: unknown) => this.failure.set(`The layer failed: ${String(error)}`));
  }

  private async moveAsync(id: string, action: string): Promise<void> {
    const handle = this.handles.find(t => t.id === id);
    await (action === "Back" ? handle?.goBackAsync() : handle?.goForwardAsync());
  }

  private async toggleToolsAsync(id: string): Promise<void> {
    const handle = this.handles.find(t => t.id === id);
    if (handle?.hasDeveloperTools === true)
      await handle.closeDeveloperToolsAsync();
    else
      this.tools.set(String(await handle?.openDeveloperToolsAsync()));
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
