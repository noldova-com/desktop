/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { homedir } from "node:os";
import path from "node:path";

import "@noldova/context.core";
import { NotificationPost, NotificationSeverity, type QualifiedName, ShellNotifications } from "@noldova/desktop.protocol";

import { KeyFolderNotPrivateException } from "../../exceptions/key-folder-not-private.exception.js";
import { TerminalHostNameTakenException } from "../../exceptions/terminal-host-name-taken.exception.js";
import type { TerminalHostOptions } from "../../models/terminal-host-options.js";
import type { TerminalHostPlace } from "../../models/terminal-host-place.js";
import { Resources } from "../../resources.js";
import type { NotificationCenter } from "../notifications/notification-center.js";
import type { TerminalHostPlaces } from "./terminal-host-places.js";

export class TerminalHostNotices {
  private readonly places: Pick<TerminalHostPlaces, "listHeldAsync" | "isOfInstallation">;
  private readonly log: (text: string) => void;
  private readonly warningDelay: number;
  private readonly checkInterval: number;
  private readonly home: string;
  private readonly told: Map<string, string> = new Map<string, string>();
  private waiting: number = 0;
  private warning: NodeJS.Timeout | undefined;
  private check: NodeJS.Timeout | undefined;
  private used: string | undefined;
  private failure: { id: string | null; readonly text: string } | null = null;
  private hasWindow: boolean = false;

  public center: Pick<NotificationCenter, "post" | "dismiss"> | null = null;

  public constructor(places: Pick<TerminalHostPlaces, "listHeldAsync" | "isOfInstallation">, log: (text: string) => void,
    warningDelay: number = Resources.terminalHostWarningDelay, checkInterval: number = Resources.heldPlaceCheckInterval, home: string = homedir()) {
    this.places = places;
    this.log = log;
    this.warningDelay = warningDelay;
    this.checkInterval = checkInterval;
    this.home = home;
  }

  public openWindow(): void {
    this.hasWindow = true;
    this.showFailure();
  }

  public begin(): void {
    this.waiting++;
    if (this.waiting === 1)
      this.startClock();
  }

  public succeed(isReached: boolean): void {
    this.leave();
    if (isReached && this.waiting > 0)
      this.startClock();
    if (isReached)
      this.takeBackFailure();
  }

  public fail(error: unknown, isStart: boolean): void {
    this.leave();
    if (isStart)
      this.warn(this.explain(error));
  }

  public async tellHeldAsync(used: { readonly options: TerminalHostOptions } | null): Promise<void> {
    this.used = used?.options.discoveryFile;
    try {
      const held = await this.listOthersAsync();
      if (held.some(t => this.places.isOfInstallation(t)))
        this.tell(ShellNotifications.olderTerminals, Resources.olderTerminalsTitle, Resources.olderTerminalsText);
      if (held.some(t => !this.places.isOfInstallation(t)))
        this.tell(ShellNotifications.otherTerminals, Resources.otherTerminalsTitle, Resources.otherTerminalsText);
      if (held.length > 0 && Object.isUndefined(this.check)) {
        this.check = setInterval(() => void this.checkHeldAsync(), this.checkInterval);
        this.check.unref();
      }
    }
    catch (error) {
      this.log(Resources.formatPlaceNotRead(String(error)));
    }
  }

  private startClock(): void {
    clearTimeout(this.warning);
    this.warning = setTimeout(() => this.warn(Resources.terminalHostSilentText), this.warningDelay);
    this.warning.unref();
  }

  private leave(): void {
    this.waiting--;
    if (this.waiting === 0)
      clearTimeout(this.warning);
  }

  private async checkHeldAsync(): Promise<void> {
    try {
      const held = await this.listOthersAsync();
      if (!held.some(t => this.places.isOfInstallation(t)))
        this.takeBack(ShellNotifications.olderTerminals);
      if (!held.some(t => !this.places.isOfInstallation(t)))
        this.takeBack(ShellNotifications.otherTerminals);
      if (held.length === 0) {
        clearInterval(this.check);
        this.check = undefined;
      }
    }
    catch (error) {
      this.log(Resources.formatPlaceNotRead(String(error)));
    }
  }

  private async listOthersAsync(): Promise<readonly TerminalHostPlace[]> {
    return (await this.places.listHeldAsync()).filter(t => t.options.discoveryFile !== this.used);
  }

  private tell(kind: QualifiedName, title: string, text: string): void {
    if (!Object.isNull(this.center) && !this.told.has(kind.text))
      this.told.set(kind.text, this.center.post(TerminalHostNotices.create(kind, title, text)));
  }

  private takeBack(kind: QualifiedName): void {
    const id = this.told.get(kind.text);
    if (!Object.isUndefined(id))
      this.center?.dismiss(id);
  }

  private warn(text: string): void {
    if (this.failure?.text === text)
      return;
    this.failure = { id: null, text };
    this.showFailure();
  }

  private showFailure(): void {
    if (!this.hasWindow || Object.isNull(this.center) || Object.isNull(this.failure) || !Object.isNull(this.failure.id))
      return;
    this.failure.id = this.center.post(TerminalHostNotices.create(ShellNotifications.terminalsUnavailable, Resources.terminalsUnavailableTitle, this.failure.text));
  }

  private takeBackFailure(): void {
    const id = this.failure?.id;
    if (Object.isString(id))
      this.center?.dismiss(id);
    this.failure = null;
  }

  private explain(error: unknown): string {
    if (error instanceof KeyFolderNotPrivateException)
      return Resources.formatTerminalFolderNotPrivate(this.shorten(error.folder), error.isOfAnotherAccount);
    if (error instanceof TerminalHostNameTakenException)
      return Resources.formatTerminalHostNameTaken(this.shorten(error.path), error.isFolder);
    return Resources.terminalHostSilentText;
  }

  private shorten(file: string): string {
    return file.startsWith(this.home + path.sep) ? Resources.homeFolderSign + file.slice(this.home.length) : file;
  }

  private static create(kind: QualifiedName, title: string, text: string): NotificationPost {
    return new NotificationPost(kind, Resources.terminalHostClientName, title, text, NotificationSeverity.Warning, null, [], null);
  }
}
