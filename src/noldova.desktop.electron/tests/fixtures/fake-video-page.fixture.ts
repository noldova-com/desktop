/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type Context, createContext, runInContext } from "node:vm";

import { Resources } from "../../src/resources.js";
import { FakeMutationObserver } from "./fake-mutation-observer.fixture.js";
import { FakePrintDocument } from "./fake-print-document.fixture.js";
import { FakePrintElement } from "./fake-print-element.fixture.js";
import { FakePrintPress } from "./fake-print-press.fixture.js";
import { FakeSubmitEvent } from "./fake-submit-event.fixture.js";
import { FakeUserActivation } from "./fake-user-activation.fixture.js";
import { FakeVideo } from "./fake-video.fixture.js";
import type { FakeVideoEvent } from "./fake-video-event.fixture.js";
import { FakeVideoWindow } from "./fake-video-window.fixture.js";

export class FakeVideoPage {
  public readonly document: FakePrintDocument = new FakePrintDocument();
  public readonly notes: string[] = [];
  public readonly warnings: unknown[] = [];
  public readonly page: Context;
  public time: number = 1000;
  public readonly activation: FakeUserActivation = new FakeUserActivation();
  private readonly window: FakeVideoWindow = new FakeVideoWindow();
  private readonly host: Context;
  private look: (() => void) | null = null;
  private readonly methods: readonly (readonly [object, string, PropertyDescriptor])[] = [
    [FakeVideo.prototype, "requestPictureInPicture"], [FakePrintDocument.prototype, "exitPictureInPicture"], [FakePrintDocument.prototype, "execCommand"]
  ].map(([owner, name]) => [Object(owner), String(name), Object.getOwnPropertyDescriptor(owner, String(name)) ?? {}]);

  public constructor() {
    const shared = {
      document: this.document, visualViewport: new EventTarget(), EventTarget, Event, MouseEvent: FakePrintPress, SubmitEvent: FakeSubmitEvent, DOMException, URL, origin: "https://example.com",
      console: { warn: (t: unknown) => this.warnings.push(t) }, navigator: { userActivation: this.activation }
    };
    this.page = createContext({ ...shared, Document: FakePrintDocument, Element: FakePrintElement, HTMLVideoElement: FakeVideo, print: () => undefined });
    this.host = createContext({
      ...shared, HTMLVideoElement: FakeVideo, MutationObserver: FakeMutationObserver, performance: { now: () => this.time }, noldovaNoteVideo: (t: string) => this.notes.push(t),
      addEventListener: (name: string, listener: (event: FakeVideoEvent) => void) => this.window.addEventListener(name, listener),
      setTimeout: (run: (until: number) => void, milliseconds: number, until: number) => this.wait(() => run(until), milliseconds),
      clearTimeout: () => {
        this.look = null;
      }
    });
    runInContext(Resources.formatPrintWrapScript("key-1", true), this.page);
  }

  public judge(isControlled: boolean): void {
    runInContext(Resources.formatPrintJudgeScript("key-1", isControlled, null, null, true), this.host);
  }

  public noteHiddenButton(): void {
    this.host["noldovaHideVideoButton"] = () => this.notes.push("Button hidden");
  }

  public async askAsync(video: unknown): Promise<string> {
    this.page["video"] = video;
    return String(await runInContext("HTMLVideoElement.prototype.requestPictureInPicture.call(video).catch(t => t.name)", this.page));
  }

  public leaveByPage(): void {
    runInContext("void document.exitPictureInPicture()", this.page);
  }

  public tell(name: string, video: FakeVideo, isInDocument: boolean = false, isTrusted: boolean = true): void {
    if (isInDocument)
      this.window.tell(name, video, isTrusted);
    video.tell(name, video, isTrusted);
  }

  public press(name: string = "pointerup", isTrusted: boolean = true, element: string = "div", key?: string): void {
    this.window.tell(name, { localName: element }, isTrusted, key);
  }

  public get heardNames(): readonly string[] {
    return this.window.heardNames;
  }

  public get isLooking(): boolean {
    return this.look !== null;
  }

  public passTurns(count: number): void {
    for (let turn = 0; turn < count; turn += 1) {
      const look = this.look;
      this.look = null;
      look?.();
    }
  }

  public openDocument(video: FakeVideo | null = null): void {
    video?.forget();
    this.window.forget();
    this.document.forget();
  }

  public watchAgain(): void {
    runInContext(Resources.videoWatchAgainScript, this.host);
  }

  public followIn(root: object): unknown {
    this.host["root"] = root;
    return runInContext(`(${Resources.videoFollowInRootScript}).call(root)`, this.host);
  }

  public leaveOther(target: object): Promise<string> {
    this.page["target"] = target;
    return runInContext("Document.prototype.exitPictureInPicture.call(target).then(() => \"left\", t => t.name)", this.page) as Promise<string>;
  }

  private wait(run: () => void, milliseconds: number): number {
    this.look = () => {
      this.time += milliseconds;
      run();
    };
    return 1;
  }

  public restore(): void {
    for (const [owner, name, method] of this.methods)
      Object.defineProperty(owner, name, method);
  }
}
