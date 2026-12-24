/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IDownloadHost, ISpellCheckHost, IWebViewDownloadItem } from "@noldova/desktop.electron";

import { FakePermissionHost } from "./fake-permission-host.fixture.js";
import { ListenerRegistry } from "./listener-registry.fixture.js";

export class FakeSession extends FakePermissionHost implements IDownloadHost, ISpellCheckHost {
  private readonly listeners: ListenerRegistry = new ListenerRegistry();

  public readonly spellCalls: string[] = [];
  public isSpellChecking: boolean = true;
  public refusal: Error | null = null;

  public on(event: "will-download", listener: (event: unknown, item: IWebViewDownloadItem) => void): this {
    this.listeners.add(event, listener);
    return this;
  }

  public download(item: IWebViewDownloadItem): void {
    this.listeners.emit("will-download", {}, item);
  }

  public setSpellCheckerEnabled(isEnabled: boolean): void {
    this.spellCalls.push(`enabled ${isEnabled}`);
    this.isSpellChecking = isEnabled;
  }

  public setSpellCheckerLanguages(languages: string[]): void {
    if (!Object.isNull(this.refusal))
      throw this.refusal;
    this.spellCalls.push(`languages ${languages.join(",")}`);
    this.isSpellChecking = languages.length > 0;
  }

  public setSpellCheckerDictionaryDownloadURL(url: string): void {
    this.spellCalls.push(`url ${url}`);
  }

  public addWordToSpellCheckerDictionary(word: string): boolean {
    this.spellCalls.push(`add ${word}`);
    return true;
  }
}
