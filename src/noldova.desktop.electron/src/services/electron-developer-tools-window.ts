/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { fileURLToPath } from "node:url";

import { BrowserWindow, type Rectangle, type Session, type WebContents, session } from "electron";

import "@noldova/context.core";

import type { IDeveloperToolsFont } from "../interfaces/i-developer-tools-font.js";
import type { IDeveloperToolsOptions } from "../interfaces/i-developer-tools-options.js";
import type { IDeveloperToolsWindow } from "../interfaces/i-developer-tools-window.js";
import { DeveloperToolsFace } from "../models/developer-tools-face.js";
import { Resources } from "../resources.js";

export class ElectronDeveloperToolsWindow implements IDeveloperToolsWindow {
  private static readonly GUARDED: WeakSet<Session> = new WeakSet();

  private readonly window: BrowserWindow;
  private readonly guest: WebContents;
  private styles: string = String.empty;
  private stylesKey: string | null = null;

  public constructor(guest: WebContents, options: IDeveloperToolsOptions, fonts: readonly IDeveloperToolsFont[]) {
    this.guest = guest;
    const profile = session.fromPartition(`${Resources.developerToolsPartition}-${guest.id}`, { cache: false });
    ElectronDeveloperToolsWindow.guard(profile);
    this.window = new BrowserWindow({
      ...options.bounds,
      minWidth: Resources.windowMinimumWidth,
      minHeight: Resources.windowMinimumHeight,
      show: false,
      title: options.title,
      autoHideMenuBar: true,
      ...Object.isNull(options.background) ? {} : { backgroundColor: options.background },
      webPreferences: { ...Resources.popUpPreferences, session: profile, preload: fileURLToPath(new URL(Resources.developerToolsPreloadFile, import.meta.url)) }
    });
    this.window.removeMenu();
    if (options.isMaximized)
      this.window.maximize();
    const page = this.window.webContents;
    page.ipc.on(Resources.developerToolsFontsChannel, event => {
      event.returnValue = fonts;
    });
    this.window.on(Resources.pageTitleUpdatedEvent, event => event.preventDefault());
    page.on(Resources.willFrameNavigateEvent, navigation => {
      if (!navigation.url.startsWith(Resources.developerToolsScheme))
        navigation.preventDefault();
    });
    page.setWindowOpenHandler(({ url }) => {
      options.openLink(url);
      return { action: Resources.denyWindowOpen };
    });
    page.on(Resources.didNavigateEvent, () => {
      this.stylesKey = null;
      void this.styleAsync();
    });
    const openLink = (_event: unknown, url: string): void => options.openLink(url);
    guest.on(Resources.developerToolsOpenUrlEvent, openLink);
    this.window.on(Resources.closedEvent, () => {
      if (!guest.isDestroyed())
        guest.off(Resources.developerToolsOpenUrlEvent, openLink);
    });
    guest.setDevToolsWebContents(page);
    guest.openDevTools({ mode: "detach", activate: false });
  }

  public static async openAsync(guest: WebContents, options: IDeveloperToolsOptions): Promise<ElectronDeveloperToolsWindow | null> {
    const host = guest.hostWebContents;
    const fonts = Object.isNull(host) ? [] : await ElectronDeveloperToolsWindow.readFontsAsync(host, options);
    return options.signal.aborted || guest.isDestroyed() ? null : new ElectronDeveloperToolsWindow(guest, options, fonts);
  }

  public show(): void {
    this.window.show();
  }

  public close(): void {
    if (this.window.isDestroyed())
      return;
    this.window.emit(Resources.closeEvent);
    this.window.destroy();
  }

  public setTitle(title: string): void {
    this.window.setTitle(title);
  }

  public setStyles(styles: string): void {
    this.styles = styles;
    void this.styleAsync();
  }

  public inspect(x: number, y: number): void {
    this.guest.inspectElement(x, y);
  }

  public getNormalBounds(): Rectangle {
    return this.window.getNormalBounds();
  }

  public isMaximized(): boolean {
    return this.window.isMaximized();
  }

  public on<TValues extends unknown[]>(event: string, listener: (...values: TValues) => void): unknown {
    const emitter: NodeJS.EventEmitter = event === Resources.beforeInputEvent ? this.window.webContents : this.window;
    return emitter.on(event === Resources.closingEvent ? Resources.closeEvent : event, listener);
  }

  private async styleAsync(): Promise<void> {
    const page = this.window.webContents;
    if (!page.getURL().startsWith(Resources.developerToolsScheme))
      return;
    const previous = this.stylesKey;
    const key = await page.insertCSS(this.styles).catch(() => null);
    if (Object.isNull(key) || page.isDestroyed())
      return;
    this.stylesKey = key;
    if (!Object.isNull(previous))
      await page.removeInsertedCSS(previous).catch(() => undefined);
  }

  private static async readFontsAsync(host: WebContents, options: IDeveloperToolsOptions): Promise<readonly IDeveloperToolsFont[]> {
    const page = host.getURL();
    const faces = options.faces.filter(t => DeveloperToolsFace.isServedWith(t.address, page));
    const read = await Promise.all(faces.map(async ({ family, weight, style, address }) => {
      const answer = await host.session.fetch(address).catch(() => null);
      return answer?.ok === true ? { family, weight, style, bytes: new Uint8Array(await answer.arrayBuffer()) } : null;
    }));
    return read.filter(t => !Object.isNull(t));
  }

  private static guard(profile: Session): void {
    if (ElectronDeveloperToolsWindow.GUARDED.has(profile))
      return;
    ElectronDeveloperToolsWindow.GUARDED.add(profile);
    profile.webRequest.onBeforeRequest((request, callback) => callback({ cancel: !Resources.developerToolsSchemes.some(t => request.url.startsWith(t)) }));
    profile.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    profile.setPermissionCheckHandler(() => false);
    profile.setDevicePermissionHandler(() => false);
  }
}
