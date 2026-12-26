/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type Context, createContext, runInContext } from "node:vm";

import { Resources } from "../../src/resources.js";
import { FakePrintDocument } from "./fake-print-document.fixture.js";
import { FakePrintElement } from "./fake-print-element.fixture.js";
import { FakePrintPress } from "./fake-print-press.fixture.js";
import { FakeSubmitEvent } from "./fake-submit-event.fixture.js";
import { FakeVideo } from "./fake-video.fixture.js";
import { FakeVideoEvent } from "./fake-video-event.fixture.js";

export class FakeVideoPage {
  public readonly document: FakePrintDocument = new FakePrintDocument();
  public readonly notes: string[] = [];
  public readonly warnings: unknown[] = [];
  public readonly page: Context;
  public time: number = 1000;
  private readonly window: EventTarget = new EventTarget();
  private readonly host: Context;
  private readonly methods: readonly (readonly [object, string, PropertyDescriptor])[] = [
    [FakeVideo.prototype, "requestPictureInPicture"], [FakePrintDocument.prototype, "exitPictureInPicture"], [FakePrintDocument.prototype, "execCommand"]
  ].map(([owner, name]) => [Object(owner), String(name), Object.getOwnPropertyDescriptor(owner, String(name)) ?? {}]);

  public constructor() {
    const shared = {
      document: this.document, EventTarget, Event, MouseEvent: FakePrintPress, SubmitEvent: FakeSubmitEvent, DOMException, URL, origin: "https://example.com",
      console: { warn: (t: unknown) => this.warnings.push(t) }, navigator: { userActivation: { hasBeenActive: false } }
    };
    this.page = createContext({ ...shared, Document: FakePrintDocument, Element: FakePrintElement, HTMLVideoElement: FakeVideo, print: () => undefined });
    this.host = createContext({
      ...shared, performance: { now: () => this.time }, noldovaNoteVideo: (t: string) => this.notes.push(t),
      addEventListener: (name: string, listener: (event: Event) => void, isCapture: boolean) => this.window.addEventListener(name, listener, isCapture)
    });
    runInContext(Resources.formatPrintWrapScript("key-1"), this.page);
  }

  public judge(isControlled: boolean): void {
    runInContext(Resources.formatPrintJudgeScript("key-1", isControlled, null, null), this.host);
  }

  public async askAsync(video: unknown): Promise<string> {
    this.page["video"] = video;
    return String(await runInContext("HTMLVideoElement.prototype.requestPictureInPicture.call(video).catch(t => t.name)", this.page));
  }

  public leaveByPage(): void {
    runInContext("void document.exitPictureInPicture()", this.page);
  }

  public tell(name: string, video: FakeVideo, isInDocument: boolean = false): void {
    if (isInDocument)
      this.window.dispatchEvent(new FakeVideoEvent(name, video));
    video.dispatchEvent(new Event(name));
  }

  public unload(): void {
    this.window.dispatchEvent(new Event("pagehide"));
  }

  public restore(): void {
    for (const [owner, name, method] of this.methods)
      Object.defineProperty(owner, name, method);
  }
}
