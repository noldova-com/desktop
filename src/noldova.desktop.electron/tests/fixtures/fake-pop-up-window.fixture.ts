/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { MessageBoxOptions, MessageBoxReturnValue } from "electron";

import "@noldova/context.core";
import type { IPopUpWindow } from "@noldova/desktop.electron";

import { FakeWebViewContents } from "./fake-web-view-contents.fixture.js";
import { ListenerRegistry } from "./listener-registry.fixture.js";

export class FakePopUpWindow implements IPopUpWindow {
  private readonly listeners: ListenerRegistry = new ListenerRegistry();
  public readonly contents: FakeWebViewContents;
  public openerOrigin: string | null = "https://example.com";
  public hint: string | undefined;
  public shownOrigins: number = 0;
  public closes: number = 0;
  public destroyed: boolean = false;
  public focused: boolean = false;
  public readonly questions: MessageBoxOptions[] = [];
  public answerAsync: (options: MessageBoxOptions) => Promise<MessageBoxReturnValue> = () => Promise.withResolvers<MessageBoxReturnValue>().promise;

  public constructor(contentsId: number) {
    this.contents = new FakeWebViewContents(contentsId);
  }

  public showOrigin(hint?: string): void {
    this.hint = hint;
    this.shownOrigins += 1;
  }

  public askAsync(options: MessageBoxOptions): Promise<MessageBoxReturnValue> {
    this.questions.push(options);
    return this.answerAsync(options);
  }

  public close(): void {
    this.closes += 1;
    if (this.destroyed)
      return;
    this.destroyed = true;
    this.contents.destroyed = true;
    this.listeners.emit("closed");
  }

  public isDestroyed(): boolean {
    return this.destroyed;
  }

  public isFocused(): boolean {
    return this.focused;
  }

  public gainFocus(): void {
    this.focused = true;
    this.listeners.emit("focus");
  }

  public on(event: string, listener: (...values: never[]) => void): this {
    this.listeners.add(event, listener);
    return this;
  }
}
