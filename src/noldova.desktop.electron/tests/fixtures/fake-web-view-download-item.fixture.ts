/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { IWebViewDownloadItem } from "@noldova/desktop.electron";

import { ListenerRegistry } from "./listener-registry.fixture.js";

export class FakeWebViewDownloadItem implements IWebViewDownloadItem {
  private readonly listeners: ListenerRegistry = new ListenerRegistry();
  private readonly name: string;
  private readonly type: string;
  private readonly addresses: readonly string[];
  private state: string = "progressing";
  private path: string = String.empty;
  private paused: boolean = false;
  private isDestroyed: boolean = false;

  public received: number = 0;
  public isResumable: boolean = true;
  public defaultPath: string | null = null;

  public constructor(name: string = "report.pdf", type: string = "application/pdf", addresses: readonly string[] = ["https://example.com/report.pdf"]) {
    this.name = name;
    this.type = type;
    this.addresses = addresses;
  }

  public getURL(): string {
    return this.read(this.addresses.at(-1) ?? String.empty);
  }

  public getURLChain(): readonly string[] {
    return this.read(this.addresses);
  }

  public getFilename(): string {
    return this.read(this.name);
  }

  public getMimeType(): string {
    return this.read(this.type);
  }

  public getReceivedBytes(): number {
    return this.read(this.received);
  }

  public getTotalBytes(): number {
    return this.read(100);
  }

  public getSavePath(): string {
    return this.read(this.path);
  }

  public getState(): string {
    return this.read(this.state);
  }

  public isPaused(): boolean {
    return this.read(this.paused);
  }

  public canResume(): boolean {
    return this.read(this.isResumable);
  }

  public setSavePath(path: string): void {
    this.path = this.read(path);
  }

  public setSaveDialogOptions(options: { readonly defaultPath: string }): void {
    this.defaultPath = this.read(options.defaultPath);
  }

  public pause(): void {
    this.paused = this.read(true);
  }

  public resume(): void {
    this.paused = this.read(false);
    this.state = "progressing";
  }

  public cancel(): void {
    this.finish(this.read("cancelled"));
  }

  public on(event: "updated", listener: () => void): unknown {
    this.listeners.add(event, listener);
    return this;
  }

  public once(event: "done", listener: () => void): unknown {
    this.listeners.add(event, listener);
    return this;
  }

  public receive(bytes: number): void {
    this.received = bytes;
    this.listeners.emit("updated");
  }

  public interrupt(): void {
    this.state = "interrupted";
    this.listeners.emit("updated");
  }

  public finish(state: string): void {
    this.state = state;
    this.listeners.emit("done");
    this.isDestroyed = true;
  }

  private read<T>(value: T): T {
    if (this.isDestroyed)
      throw new TypeError("Object has been destroyed");
    return value;
  }
}
