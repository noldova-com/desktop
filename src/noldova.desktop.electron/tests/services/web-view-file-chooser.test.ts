/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewFileRequest } from "../../src/models/web-view-file-request.js";
import { WebViewFileChooser } from "../../src/services/web-view-file-chooser.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewFileChooserTests {
  private static readonly OPENED: object = { frameId: "main", mode: "selectSingle", backendNodeId: 9 };
  private static readonly FIELD: object = { accept: ".txt", multiple: false, wantsFolder: false, origin: "https://example.com" };

  private readonly contents: FakeWebViewContents = new FakeWebViewContents(41);
  private readonly logs: string[] = [];
  private readonly fields: (object | undefined)[] = [];
  private readonly asked: WebViewFileRequest[] = [];
  private paths: readonly string[] = ["/chosen/one.txt"];
  private givenCount: number = 0;
  private askAsync: () => Promise<readonly string[]> = () => Promise.resolve(this.paths);

  @TestMethod
  @TestData("", "")
  @TestData("frame-1", "frame-1 DOM.setFileInputFiles")
  public async givesTheChosenFilesToTheFieldThatAsked(session: string, expected: string): Promise<void> {
    const chooser = this.create(WebViewFileChooserTests.FIELD, WebViewFileChooserTests.FIELD);

    Assert.isNull(await chooser.chooseAsync(this.contents, WebViewFileChooserTests.OPENED, session, () => true));

    Assert.areEqual(1, this.givenCount);
    Assert.areEqual("example.com .txt", this.asked.map(t => `${t.site} ${t.accept}`).join(","));
    Assert.areEqual(JSON.stringify([{ backendNodeId: 9, files: ["/chosen/one.txt"] }]), JSON.stringify(this.sent("DOM.setFileInputFiles")));
    Assert.areEqual(expected, this.contents.debugger.framed.filter(t => t.includes("setFileInputFiles")).join(","));
    Assert.areEqual(JSON.stringify([{ backendNodeId: 9, executionContextId: 7 }, { backendNodeId: 9, executionContextId: 7 }]), JSON.stringify(this.sent("DOM.resolveNode")));
  }

  @TestMethod
  public async asksForNoFolderForAFrameWithoutASite(): Promise<void> {
    const chooser = this.create({ accept: "", multiple: false, wantsFolder: true, origin: "null" });

    Assert.areEqual("folderWithoutSite", await chooser.chooseAsync(this.contents, WebViewFileChooserTests.OPENED, String.empty, () => true));

    Assert.areEqual(0, this.asked.length);
  }

  @TestMethod
  public async tellsTheFieldOfACancelAndGivesItNothing(): Promise<void> {
    this.paths = [];
    const chooser = this.create(WebViewFileChooserTests.FIELD, undefined);

    Assert.isNull(await chooser.chooseAsync(this.contents, WebViewFileChooserTests.OPENED, String.empty, () => true));

    Assert.isTrue(String(Reflect.get(this.sent("Runtime.callFunctionOn").at(-1) ?? {}, "functionDeclaration")).includes("new Event(\"cancel\""));
    Assert.areEqual(0, this.givenCount);
    Assert.areEqual(0, this.sent("DOM.setFileInputFiles").length);
  }

  @TestMethod
  public async refusesAChooserWithoutAFieldAFieldThatIsNoneAndASecondOneWhileItAsks(): Promise<void> {
    const waiting = Promise.withResolvers<readonly string[]>();
    this.askAsync = () => waiting.promise;
    const chooser = this.create(undefined, WebViewFileChooserTests.FIELD, WebViewFileChooserTests.FIELD);

    Assert.areEqual("fileChooser", await chooser.chooseAsync(this.contents, { frameId: "main", mode: "selectSingle" }, String.empty, () => true));
    Assert.areEqual("fileChooser", await chooser.chooseAsync(this.contents, WebViewFileChooserTests.OPENED, String.empty, () => true));
    const first = chooser.chooseAsync(this.contents, WebViewFileChooserTests.OPENED, String.empty, () => true);
    Assert.areEqual("fileChooser", await chooser.chooseAsync(this.contents, WebViewFileChooserTests.OPENED, String.empty, () => true));
    waiting.resolve(["/chosen/one.txt"]);

    Assert.isNull(await first);
    Assert.areEqual(1, this.asked.length);
  }

  @TestMethod
  public async knowsWhichFieldItAsksForUntilItHasTheAnswer(): Promise<void> {
    const waiting = Promise.withResolvers<readonly string[]>();
    this.askAsync = () => waiting.promise;
    const chooser = this.create(WebViewFileChooserTests.FIELD, WebViewFileChooserTests.FIELD);
    const asks = (): string => [
      chooser.isAskingFor(WebViewFileChooserTests.OPENED, "frame-1"),
      chooser.isAskingFor(WebViewFileChooserTests.OPENED, String.empty),
      chooser.isAskingFor({ frameId: "main", mode: "selectSingle", backendNodeId: 10 }, "frame-1"),
      chooser.isAskingFor({ frameId: "main", mode: "selectSingle" }, "frame-1")
    ].join(" ");
    const before = asks();

    const answer = chooser.chooseAsync(this.contents, WebViewFileChooserTests.OPENED, "frame-1", () => true);
    const during = asks();
    waiting.resolve(["/chosen/one.txt"]);
    await answer;

    Assert.areEqual("false false false false", before);
    Assert.areEqual("true false false false", during);
    Assert.areEqual(before, asks());
  }

  @TestMethod
  @TestData(1, 0)
  @TestData(2, 1)
  @TestData(3, 1)
  public async givesNothingOnceTheViewMayNotTakeFiles(allowedChecks: number, asked: number): Promise<void> {
    const chooser = this.create(WebViewFileChooserTests.FIELD, WebViewFileChooserTests.FIELD);
    let checks = 0;

    Assert.areEqual("fileChooser", await chooser.chooseAsync(this.contents, WebViewFileChooserTests.OPENED, String.empty, () => {
      checks += 1;
      return checks < allowedChecks;
    }));

    Assert.areEqual(asked, this.asked.length);
    Assert.areEqual(0, this.givenCount);
    Assert.areEqual(0, this.sent("DOM.setFileInputFiles").length);
  }

  @TestMethod
  @TestData(undefined)
  @TestData({ accept: "", multiple: true, wantsFolder: false, origin: "https://example.com" })
  @TestData({ accept: "", multiple: false, wantsFolder: true, origin: "https://example.com" })
  public async givesNothingToAFieldThatChangedMeanwhile(changed: object | undefined): Promise<void> {
    const chooser = this.create(WebViewFileChooserTests.FIELD, changed);

    Assert.areEqual("fileChooser", await chooser.chooseAsync(this.contents, WebViewFileChooserTests.OPENED, String.empty, () => true));

    Assert.areEqual(0, this.sent("DOM.setFileInputFiles").length);
  }

  @TestMethod
  @TestData("No frame for given id found", "")
  @TestData("The engine refused.", "Web view 1 could not give the page the chosen files: Error: The engine refused.")
  public async logsWhyThePageGotNothingUnlessItHasGone(failure: string, expected: string): Promise<void> {
    const chooser = this.create(WebViewFileChooserTests.FIELD, WebViewFileChooserTests.FIELD);
    this.contents.debugger.replies.set("DOM.setFileInputFiles", () => Promise.reject(new Error(failure)));

    Assert.areEqual("fileChooser", await chooser.chooseAsync(this.contents, WebViewFileChooserTests.OPENED, String.empty, () => true));

    Assert.areEqual(expected, this.logs.join("|"));
    Assert.areEqual(0, this.givenCount);
  }

  private create(...fields: readonly (object | undefined)[]): WebViewFileChooser {
    this.fields.push(...fields);
    this.contents.debugger.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));
    this.contents.debugger.replies.set("DOM.resolveNode", () => Promise.resolve({ object: { objectId: "node" } }));
    this.contents.debugger.replies.set("Runtime.callFunctionOn", () => {
      const field = this.fields.shift();
      return Promise.resolve({ result: Object.isUndefined(field) ? { type: "undefined" } : { type: "object", value: field } });
    });
    return new WebViewFileChooser("1", request => {
      this.asked.push(request);
      return this.askAsync();
    }, () => {
      this.givenCount += 1;
    }, t => this.logs.push(t));
  }

  private sent(method: string): readonly object[] {
    return this.contents.debugger.sent.filter(t => t.method === method).map(t => t.params);
  }
}
