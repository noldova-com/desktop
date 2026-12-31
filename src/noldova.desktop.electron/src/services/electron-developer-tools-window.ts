/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { EventEmitter } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { BaseWindow, BrowserWindow, type Rectangle, type Session, type WebContents, WebContentsView, screen, session } from "electron";

import "@noldova/context.core";
import { WebViewToolsDock } from "@noldova/desktop.protocol";

import type { IDeveloperToolsFont } from "../interfaces/i-developer-tools-font.js";
import type { IDeveloperToolsOptions } from "../interfaces/i-developer-tools-options.js";
import type { IDeveloperToolsWindow } from "../interfaces/i-developer-tools-window.js";
import { DeveloperToolsFace } from "../models/developer-tools-face.js";
import { Resources } from "../resources.js";

export class ElectronDeveloperToolsWindow implements IDeveloperToolsWindow {
  private static readonly GUARDED: WeakSet<Session> = new WeakSet();
  private static readonly COVERED: WeakMap<BrowserWindow, Map<ElectronDeveloperToolsWindow, Rectangle>> = new WeakMap();

  private readonly view: WebContentsView;
  private readonly guest: WebContents;
  private readonly app: BrowserWindow | null;
  private readonly background: string | null;
  private readonly events: EventEmitter = new EventEmitter();
  private readonly openLink: (event: unknown, url: string) => void;
  private readonly closedWithApp: () => void = () => this.end();
  private window: BaseWindow | null = null;
  private title: string;
  private size: Rectangle | null = null;
  private placed: Rectangle | null = null;
  private part: symbol | null = null;
  private shift: string | null = null;
  private styles: string = String.empty;
  private stylesKey: string | null = null;
  private isEnded: boolean = false;
  private dock: WebViewToolsDock = WebViewToolsDock.Window;

  public constructor(guest: WebContents, options: IDeveloperToolsOptions, fonts: readonly IDeveloperToolsFont[]) {
    this.guest = guest;
    this.app = Object.isNull(guest.hostWebContents) ? null : BrowserWindow.fromWebContents(guest.hostWebContents);
    this.background = options.background;
    this.title = options.title;
    this.openLink = (_event, url) => options.openLink(url);
    const profile = session.fromPartition(`${Resources.developerToolsPartition}-${guest.id}`, { cache: false });
    ElectronDeveloperToolsWindow.guard(profile);
    this.view = new WebContentsView({
      webPreferences: { ...Resources.popUpPreferences, session: profile, preload: fileURLToPath(new URL(Resources.developerToolsPreloadFile, import.meta.url)) }
    });
    if (!Object.isNull(options.background))
      this.view.setBackgroundColor(options.background);
    const page = this.view.webContents;
    page.ipc.on(Resources.developerToolsFontsChannel, event => {
      event.returnValue = fonts;
    });
    page.ipc.on(Resources.developerToolsDockChannel, (_event, side: unknown) => {
      if (side === Resources.closedEvent) {
        setImmediate(() => this.close());
        return;
      }
      const dock = Object.isString(side) ? Resources.developerToolsSides.get(side) : undefined;
      if (!Object.isUndefined(dock))
        this.events.emit(Resources.dockChosenEvent, dock);
    });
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
    page.on(Resources.didFinishLoadEvent, () => this.tellAgain());
    page.on(Resources.inputEvent, (_event, input) => {
      if (Object.isNull(this.window) && Resources.personPressTypes.includes(input.type))
        this.events.emit(Resources.pressedEvent);
    });
    guest.on(Resources.developerToolsOpenUrlEvent, this.openLink);
    this.app?.on(Resources.closedEvent, this.closedWithApp);
    this.moveTo(options.dock, options.bounds, options.isMaximized);
    guest.setDevToolsWebContents(page);
    guest.openDevTools({ mode: Resources.detachMode, activate: false });
  }

  public static async openAsync(guest: WebContents, options: IDeveloperToolsOptions): Promise<ElectronDeveloperToolsWindow | null> {
    const host = guest.hostWebContents;
    const fonts = Object.isNull(host) ? [] : await ElectronDeveloperToolsWindow.readFontsAsync(host, options);
    return options.signal.aborted || guest.isDestroyed() ? null : new ElectronDeveloperToolsWindow(guest, options, fonts);
  }

  public show(): void {
    if (this.isEnded)
      return;
    this.window?.show();
    this.view.webContents.focus();
  }

  public close(): void {
    if (this.isEnded)
      return;
    if (!Object.isNull(this.window))
      this.events.emit(Resources.closingEvent);
    this.end();
  }

  public moveTo(dock: WebViewToolsDock, bounds: Rectangle, isMaximized: boolean): void {
    if (this.isEnded)
      return;
    const isOwn = dock === WebViewToolsDock.Window || Object.isNull(this.app);
    void this.dropPartAsync().catch(() => undefined);
    if (isOwn && Object.isNull(this.window)) {
      this.leaveApp();
      this.window = this.createWindow(bounds, isMaximized);
    }
    else if (!isOwn) {
      this.leaveWindow();
      if (this.app?.contentView.children.includes(this.view) === false) {
        this.putAway();
        this.app.contentView.addChildView(this.view, 0);
      }
    }
    this.dock = isOwn ? WebViewToolsDock.Window : dock;
    this.tellDock(this.dock);
  }

  public place(bounds: Rectangle | null, isAway: boolean, hasKeyboard: boolean): void {
    if (this.isEnded || !Object.isNull(this.window))
      return;
    this.placed = bounds;
    if (Object.isNull(bounds) || isAway) {
      if (!hasKeyboard && this.view.webContents.isFocused())
        this.app?.webContents.focus();
      this.putAway(bounds);
    }
    else {
      this.size = bounds;
      this.view.setBounds(bounds);
    }
    this.cover(bounds);
  }

  public async showPartAsync(part: Rectangle | null): Promise<void> {
    const bounds = this.placed;
    if (this.isEnded || Object.isNull(this.app) || !Object.isNull(this.window) || Object.isNull(bounds))
      return;
    this.putAway(bounds);
    const { webContents } = this.view;
    if (Object.isNull(part)) {
      await this.dropPartAsync();
      await this.paintAsync();
      return;
    }
    const turn = Symbol();
    this.part = turn;
    if (!webContents.debugger.isAttached())
      webContents.debugger.attach();
    const { width, height } = bounds;
    await webContents.debugger.sendCommand(Resources.developerToolsMetrics, { width, height, deviceScaleFactor: 0, mobile: false, dontSetVisibleSize: true });
    await this.shiftAsync(Resources.formatDeveloperToolsShift(part.x - bounds.x, part.y - bounds.y));
    if (this.part === turn)
      await this.paintAsync();
    if (this.part !== turn)
      await this.shiftAsync(null);
    else if (!this.isEnded)
      this.view.setBounds(part);
  }

  public async captureAsync(): Promise<string> {
    const corner = this.view.getBounds().x === Resources.developerToolsAway ? this.putInCorner() : null;
    try {
      return await this.takePictureAsync();
    }
    finally {
      const bounds = this.view.getBounds();
      if (!Object.isNull(corner) && !this.isEnded && bounds.x === corner.x && bounds.y === corner.y)
        this.putAway(bounds);
    }
  }

  public setTitle(title: string): void {
    this.title = title;
    this.window?.setTitle(title);
  }

  public setStyles(styles: string): void {
    this.styles = styles;
    void this.styleAsync();
  }

  public inspect(x: number, y: number): void {
    this.guest.inspectElement(x, y);
  }

  public getNormalBounds(): Rectangle {
    return this.window?.getNormalBounds() ?? this.view.getBounds();
  }

  public isMaximized(): boolean {
    return this.window?.isMaximized() ?? false;
  }

  public on<TValues extends unknown[]>(event: string, listener: (...values: TValues) => void): unknown {
    const emitter: NodeJS.EventEmitter = event === Resources.beforeInputEvent ? this.view.webContents : this.events;
    return emitter.on(event, listener);
  }

  private async takePictureAsync(): Promise<string> {
    const page = this.view.webContents;
    for (let turn = 0; turn < Resources.developerToolsPictureTurns && !this.isEnded && !page.isLoadingMainFrame(); turn++) {
      const { width, height } = this.view.getBounds();
      const picture = await page.capturePage();
      const pictureScale = Math.max(...picture.getScaleFactors());
      const size = picture.getSize(pictureScale);
      const scale = this.readScale() / pictureScale;
      if (!picture.isEmpty() && Math.abs(size.width - width * scale) <= scale + 1 && Math.abs(size.height - height * scale) <= scale + 1)
        return picture.toDataURL({ scaleFactor: pictureScale });
      await delay(Resources.developerToolsPictureWait);
    }
    return String.empty;
  }

  private putInCorner(): Rectangle {
    const { width, height } = this.view.getBounds();
    const corner = { x: 1 - width, y: 1 - height, width, height };
    this.view.setBounds(corner);
    return corner;
  }

  private readScale(): number {
    const bounds = (this.window ?? this.app)?.getBounds();
    return Object.isUndefined(bounds) ? 1 : screen.getDisplayMatching(bounds).scaleFactor;
  }

  private createWindow(bounds: Rectangle, isMaximized: boolean): BaseWindow {
    const window = new BaseWindow({
      ...bounds,
      minWidth: Resources.windowMinimumWidth,
      minHeight: Resources.windowMinimumHeight,
      show: false,
      title: this.title,
      autoHideMenuBar: true,
      ...Object.isNull(this.background) ? {} : { backgroundColor: this.background }
    });
    window.removeMenu();
    if (isMaximized)
      window.maximize();
    const fill = (): void => {
      const { width, height } = window.getContentBounds();
      this.view.setBounds({ x: 0, y: 0, width, height });
    };
    window.contentView.addChildView(this.view);
    fill();
    window.on(Resources.resizeEvent, fill);
    window.on(Resources.closeEvent, () => this.events.emit(Resources.closingEvent));
    window.on(Resources.closedEvent, () => {
      if (this.window !== window)
        return;
      this.window = null;
      this.end();
    });
    return window;
  }

  private leaveWindow(): void {
    const window = this.window;
    if (Object.isNull(window))
      return;
    this.events.emit(Resources.closingEvent);
    this.window = null;
    window.contentView.removeChildView(this.view);
    window.destroy();
  }

  private tellAgain(): void {
    this.tellDock(this.dock);
  }

  private leaveApp(): void {
    this.cover(null);
    if (this.app?.isDestroyed() === false)
      this.app.contentView.removeChildView(this.view);
  }

  private putAway(bounds: Rectangle | null = null): void {
    const { width, height } = bounds ?? this.size ?? { width: Resources.developerToolsWidth, height: Resources.developerToolsHeight };
    this.view.setBounds({ x: Resources.developerToolsAway, y: 0, width, height });
  }

  private async dropPartAsync(): Promise<void> {
    if (Object.isNull(this.part))
      return;
    this.part = null;
    const { webContents } = this.view;
    if (webContents.debugger.isAttached())
      webContents.debugger.detach();
    await this.shiftAsync(null);
  }

  private async shiftAsync(styles: string | null): Promise<void> {
    const { webContents } = this.view;
    const previous = this.shift;
    this.shift = Object.isNull(styles) ? null : await webContents.insertCSS(styles);
    if (!Object.isNull(previous))
      await webContents.removeInsertedCSS(previous);
  }

  private async paintAsync(): Promise<void> {
    await Promise.race([this.view.webContents.executeJavaScript(Resources.paintedScript), delay(Resources.developerToolsPartWait)]);
  }

  private cover(area: Rectangle | null): void {
    const app = this.app;
    if (Object.isNull(app) || app.isDestroyed())
      return;
    const covered = ElectronDeveloperToolsWindow.COVERED.get(app) ?? new Map<ElectronDeveloperToolsWindow, Rectangle>();
    ElectronDeveloperToolsWindow.COVERED.set(app, covered);
    if (Object.isNull(area) ? !covered.delete(this) : false)
      return;
    if (!Object.isNull(area))
      covered.set(this, area);
    app.webContents.send(Resources.coveredAreasChannel, { [Resources.areasField]: [...covered.values()] });
  }

  private tellDock(dock: WebViewToolsDock): void {
    this.view.webContents.send(Resources.developerToolsDockShownChannel, Resources.developerToolsSideNames[dock]);
  }

  private end(): void {
    if (this.isEnded)
      return;
    this.isEnded = true;
    const window = this.window;
    this.window = null;
    this.leaveApp();
    this.app?.off(Resources.closedEvent, this.closedWithApp);
    if (!this.guest.isDestroyed())
      this.guest.off(Resources.developerToolsOpenUrlEvent, this.openLink);
    const page = this.view.webContents;
    if (!page.isDestroyed())
      page.close();
    if (window?.isDestroyed() === false)
      window.destroy();
    this.events.emit(Resources.closedEvent);
  }

  private async styleAsync(): Promise<void> {
    const page = this.view.webContents;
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
