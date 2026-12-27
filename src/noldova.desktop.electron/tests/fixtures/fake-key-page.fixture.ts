/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type Context, createContext, runInContext } from "node:vm";

import "@noldova/context.core";

import { Resources } from "../../src/resources.js";
import { FakeCredentialsContainer } from "./fake-credentials-container.fixture.js";
import { FakeEventMethods } from "./fake-event-methods.fixture.js";
import { FakeLateViewport } from "./fake-late-viewport.fixture.js";
import { FakePrintDocument } from "./fake-print-document.fixture.js";
import { FakePrintElement } from "./fake-print-element.fixture.js";
import { FakePrintPress } from "./fake-print-press.fixture.js";
import { FakePublicKeyCredential } from "./fake-public-key-credential.fixture.js";
import { FakeSubmitEvent } from "./fake-submit-event.fixture.js";
import { FakeVideo } from "./fake-video.fixture.js";

export class FakeKeyPage implements Disposable {
  private readonly page: Context;
  private readonly host: Context;
  private readonly hidesPasskeys: boolean;
  private readonly timers: (() => void)[] = [];
  private readonly document: FakePrintDocument;
  private readonly viewport: FakeLateViewport;
  private readonly shared: object;
  private readonly methods: readonly (readonly [object, string, PropertyDescriptor])[] = [
    [FakeVideo.prototype, "requestPictureInPicture"], [FakePrintDocument.prototype, "exitPictureInPicture"], [FakePrintDocument.prototype, "execCommand"],
    [FakeCredentialsContainer.prototype, "get"], [FakeCredentialsContainer.prototype, "create"], [FakePublicKeyCredential, "isConditionalMediationAvailable"],
    [FakePublicKeyCredential, "getClientCapabilities"]
  ].map(([owner, name]) => [Object(owner), String(name), Object.getOwnPropertyDescriptor(owner, String(name)) ?? {}]);
  public readonly notes: string[] = [];
  public readonly warnings: unknown[] = [];

  public constructor(hidesPasskeys: boolean = true, isDeaf: boolean = false) {
    this.hidesPasskeys = hidesPasskeys;
    this.document = new FakePrintDocument(isDeaf);
    this.viewport = new FakeLateViewport(isDeaf);
    this.shared = {
      document: this.document, visualViewport: this.viewport, EventTarget: FakeEventMethods, Event, MouseEvent: FakePrintPress, SubmitEvent: FakeSubmitEvent, DOMException, URL, origin: "https://example.com"
    };
    FakeCredentialsContainer.READS.length = 0;
    FakeCredentialsContainer.answer = Promise.withResolvers<string>();
    this.page = createContext({
      ...this.shared, Document: FakePrintDocument, Element: FakePrintElement, HTMLVideoElement: FakeVideo, print: () => undefined, AbortController, AbortSignal,
      CredentialsContainer: FakeCredentialsContainer, PublicKeyCredential: FakePublicKeyCredential, credentials: new FakeCredentialsContainer()
    });
    this.host = createContext({
      ...this.shared, HTMLVideoElement: FakeVideo, MutationObserver: class {}, addEventListener: () => undefined, console: { warn: (t: unknown) => this.warnings.push(t) },
      setTimeout: (run: () => void) => this.timers.push(run)
    });
    runInContext(Resources.formatPrintWrapScript("key-1", hidesPasskeys), this.page);
  }

  public [Symbol.dispose](): void {
    for (const [owner, name, method] of this.methods)
      Object.defineProperty(owner, name, method);
  }

  public judge(isControlled: boolean): void {
    runInContext(Resources.formatPrintJudgeScript("key-1", isControlled, null, null, this.hidesPasskeys), this.host);
  }

  public replaceDocument(): void {
    this.document.forget();
    this.document.replace();
  }

  public listen(): void {
    this.document.isDeaf = false;
    this.viewport.isDeaf = false;
  }

  public hear(): void {
    this.host[Resources.videoBinding] = (note: string): void => void this.notes.push(note);
  }

  public passTurn(): void {
    for (const run of this.timers.splice(0))
      run();
  }

  public stop(): void {
    runInContext(Resources.keyStopScript, this.host);
  }

  public run(script: string): unknown {
    return runInContext(script, this.page);
  }

  public async answerAsync(script: string): Promise<string> {
    return String(await this.run(`${script}.then(t => typeof t === "object" ? JSON.stringify(t) : String(t), t => t.name)`));
  }
}
