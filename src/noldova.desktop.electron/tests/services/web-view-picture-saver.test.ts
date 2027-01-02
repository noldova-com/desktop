/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewDownloadRules, WebViewDownloads } from "@noldova/desktop.protocol";

import { Resources } from "../../src/resources.js";
import { WebViewDownloadGate } from "../../src/services/web-view-download-gate.js";
import { WebViewPictureSaver } from "../../src/services/web-view-picture-saver.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewPictureSaverTests {
  private static readonly PICTURE: string = "https://example.com/a.svg";
  private static readonly PAGE: string = "https://example.com/album";

  private readonly contents: FakeWebViewContents = new FakeWebViewContents(1);
  private readonly gate: WebViewDownloadGate = new WebViewDownloadGate(() => 0);
  private readonly saver: WebViewPictureSaver = new WebViewPictureSaver(this.gate);

  public constructor() {
    this.gate.open(new WebViewDownloadRules(WebViewDownloads.ToDownloads), () => undefined);
  }

  @TestMethod
  public namesTheOriginThePagesOwnRequestNamedAndNoneWhereItIsUnknownOrTwoRequestsDiffer(): void {
    const unknown = this.save();
    this.note(WebViewPictureSaverTests.PAGE, "script");
    const notSeen = this.save();
    this.note(WebViewPictureSaverTests.PAGE);
    this.note("https://example.com/another?page");
    const named = this.save();
    this.note("https://other.example/");
    this.note(WebViewPictureSaverTests.PAGE);
    const differing = this.save();
    this.saver.forget();
    this.note(null);
    const unnamed = this.save();
    this.saver.forget();
    this.note("https://other.example/page");
    const next = this.save();

    Assert.areEqual("null,null,https://example.com/,null,null,https://other.example/", [unknown, notSeen, named, differing, unnamed, next].join(","));
  }

  @TestMethod
  public retiresTheMarkOfASaveThatNeverStarted(): void {
    const asked: string[] = [];
    this.contents.downloadURL = (url): void => {
      asked.push(url);
      throw new Error("The page is gone.");
    };

    const isStarted = this.saver.save(this.contents, WebViewPictureSaverTests.PICTURE);

    Assert.areEqual("false Refuse", `${String(isStarted)} ${this.gate.take(WebViewPictureSaverTests.PICTURE, asked[0])}`);
  }

  @TestMethod
  public namesNoSourceForThePicturesOfAPageBeyondTheOnesItKeepsAndStillNoticesWhereAKeptOnesDiffer(): void {
    const [late, other] = ["https://example.com/late.png", "https://other.example/"];
    this.note(WebViewPictureSaverTests.PAGE);
    for (let index = 1; index < Resources.pictureSourceLimit; index++)
      this.note(WebViewPictureSaverTests.PAGE, "image", `https://example.com/${index}.png`);

    this.note(null, "image", late);
    this.note(WebViewPictureSaverTests.PAGE, "image", late);
    const beyond = this.save(late);
    const kept = this.save();
    this.note(other);
    this.note(WebViewPictureSaverTests.PAGE);
    const differing = this.save();
    this.saver.forget();
    this.note(WebViewPictureSaverTests.PAGE, "image", late);

    Assert.areEqual("null,https://example.com/,null,https://example.com/", [beyond, kept, differing, this.save(late)].join(","));
  }

  @TestMethod
  public givesEachSaveAMarkOfItsOwnThatOnlyItsDownloadBears(): void {
    this.save();
    this.save();
    const asked = this.contents.calls.map(t => t.split(" ")[1] ?? String.empty);

    const taken = [WebViewPictureSaverTests.PICTURE, ...asked, ...asked].map(t => this.gate.take(WebViewPictureSaverTests.PICTURE, t));

    Assert.areEqual(2, new Set(asked).size);
    Assert.areEqual("Start,Picture,Picture,Refuse,Refuse", taken.join(","));
  }

  private save(address: string = `${WebViewPictureSaverTests.PICTURE}#icon`): string {
    this.saver.save(this.contents, address);
    return this.contents.calls.at(-1)?.split(" ")[2] ?? String.empty;
  }

  private note(source: string | null, resourceType: string = "image", url: string = `${WebViewPictureSaverTests.PICTURE}#icon`): void {
    this.saver.note({ id: 1, url, resourceType, requestHeaders: Object.isNull(source) ? {} : { Referer: source } });
  }
}
