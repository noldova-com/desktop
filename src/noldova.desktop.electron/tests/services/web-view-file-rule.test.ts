/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { createContext, runInContext } from "node:vm";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { Resources } from "../../src/resources.js";
import { WebViewFileRule } from "../../src/services/web-view-file-rule.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewFileRuleTests {
  @TestMethod
  public async refusesDropsFromAWorldOfItsOwnInThePageOrTheFrameItIsAskedFor(): Promise<void> {
    const contents = new FakeWebViewContents(41);
    const notes: string[] = [];

    await WebViewFileRule.refuseDropsAsync(contents, t => notes.push(t));
    await WebViewFileRule.refuseDropsAsync(contents, t => notes.push(t), "frame-1");

    Assert.areEqual("Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument", contents.debugger.methods().join(","));
    Assert.areEqual("frame-1 Runtime.addBinding,frame-1 Page.addScriptToEvaluateOnNewDocument", contents.debugger.framed.join(","));
    Assert.areEqual("noldova.files,noldova.files", contents.debugger.sent.slice(0, 2).map(t => Reflect.get(t.params, "executionContextName") ?? Reflect.get(t.params, "worldName")).join(","));
    Assert.areEqual(String.empty, notes.join("|"));
  }

  @TestMethod
  @TestData("The engine refused the script.", "Error: The engine refused the script.")
  @TestData("target closed while handling command", "")
  public async tellsWhenThePageTakesDropsUnlessItHasGone(failure: string, expected: string): Promise<void> {
    const contents = new FakeWebViewContents(41);
    const notes: string[] = [];
    contents.debugger.replies.set("Page.addScriptToEvaluateOnNewDocument", () => Promise.reject(new Error(failure)));

    await WebViewFileRule.refuseDropsAsync(contents, t => notes.push(t));

    Assert.areEqual(expected, notes.join("|"));
  }

  @TestMethod
  @TestData("Page.createIsolatedWorld", "No frame for given id found", "")
  @TestData("Runtime.evaluate", "Cannot find context with specified id", "")
  @TestData("Runtime.evaluate", "target closed while handling command", "")
  @TestData("Runtime.evaluate", "The engine refused the script.", "Error: The engine refused the script.")
  public async tellsNothingOfAPageThatWentWhileItsRuleStarted(method: string, failure: string, expected: string): Promise<void> {
    const contents = new FakeWebViewContents(41);
    const notes: string[] = [];
    contents.debugger.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));
    contents.debugger.replies.set(method, () => Promise.reject(new Error(failure)));

    await WebViewFileRule.refuseDropsOnPageAsync(contents, t => notes.push(t), "main", false);

    Assert.areEqual(expected, notes.join("|"));
  }

  @TestMethod
  public async tellsEveryFrameOfASessionWhetherItsPageTakesFiles(): Promise<void> {
    const contents = new FakeWebViewContents(41);
    const notes: string[] = [];
    contents.debugger.replies.set("Page.getFrameTree", () => Promise.resolve({ frameTree: { frame: { id: "main" }, childFrames: [{ frame: { id: "inner" } }] } }));
    contents.debugger.replies.set("Page.createIsolatedWorld", params => Promise.resolve({ executionContextId: Reflect.get(params, "frameId") === "main" ? 7 : 8 }));

    await WebViewFileRule.changeDropsAsync(contents, t => notes.push(t), true, "frame-1");
    await WebViewFileRule.changeDropsAsync(contents, t => notes.push(t), false);

    Assert.areEqual("7 globalThis.noldovaTakesFiles = true;|8 globalThis.noldovaTakesFiles = true;|7 globalThis.noldovaTakesFiles = false;|8 globalThis.noldovaTakesFiles = false;",
      contents.debugger.sent.filter(t => t.method === "Runtime.evaluate").map(t => `${String(Reflect.get(t.params, "contextId"))} ${String(Reflect.get(t.params, "expression"))}`).join("|"));
    Assert.areEqual(2, contents.debugger.framed.filter(t => t === "frame-1 Runtime.evaluate").length);
    Assert.areEqual(String.empty, notes.join("|"));
  }

  @TestMethod
  @TestData("Page.getFrameTree", "The engine gave no frames.", "Error: The engine gave no frames.")
  @TestData("Page.getFrameTree", "target closed while handling command", "")
  @TestData("Runtime.evaluate", "The engine refused the script.", "Error: The engine refused the script.")
  @TestData("Runtime.evaluate", "Cannot find context with specified id", "")
  public async tellsWhenAPageKeepsItsRuleForDroppedFilesUnlessItHasGone(method: string, failure: string, expected: string): Promise<void> {
    const contents = new FakeWebViewContents(41);
    const notes: string[] = [];
    contents.debugger.replies.set("Page.getFrameTree", () => Promise.resolve({ frameTree: { frame: { id: "main" } } }));
    contents.debugger.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));
    contents.debugger.replies.set(method, () => Promise.reject(new Error(failure)));

    await WebViewFileRule.changeDropsAsync(contents, t => notes.push(t), false);

    Assert.areEqual(expected, notes.join("|"));
  }

  @TestMethod
  @TestData("Runtime.bindingCalled", { name: "noldovaNoteFile", payload: "" }, "fileChooser")
  @TestData("Runtime.bindingCalled", { name: "noldovaNoteFile", payload: "droppedFolder" }, "droppedFolder")
  @TestData("Runtime.bindingCalled", { name: "noldovaNoteFile", payload: "filesGiven" }, null)
  @TestData("Runtime.bindingCalled", { name: "other", payload: "" }, null)
  @TestData("Page.frameNavigated", {}, null)
  public readsWhatADropWasRefusedFor(method: string, params: object, expected: string | null): void {
    Assert.areEqual(expected, WebViewFileRule.readRefusal(method, params));
  }

  @TestMethod
  public tellsOnceOfADropThatGaveThePageFilesAlsoWhenThePageHoldsTheScriptTwice(): void {
    const told: string[] = [];
    const listeners: ((event: object) => void)[] = [];
    const page = createContext({
      noldovaTakesFiles: true,
      noldovaNoteFile: (payload: string): number => told.push(payload),
      addEventListener: (type: string, listener: (event: object) => void): void => {
        if (type === "drop")
          listeners.push(listener);
      }
    });
    const drop = (timeStamp: number, files: readonly string[]): string => {
      told.length = 0;
      const event = { type: "drop", isTrusted: true, timeStamp, dataTransfer: { types: ["Files"], files, items: [{ webkitGetAsEntry: (): object => ({ isDirectory: false }) }] } };
      listeners.forEach(t => t(event));
      return told.join(",");
    };

    runInContext(Resources.fileDropScript, page);
    runInContext(Resources.fileDropScript, page);

    Assert.areEqual(2, listeners.length);
    Assert.areEqual("filesGiven", drop(5, ["one.txt"]));
    Assert.areEqual("filesGiven", drop(6, ["one.txt", "two.txt"]));
    Assert.areEqual(String.empty, drop(7, []));
  }

  @TestMethod
  @TestData("Runtime.bindingCalled", { name: "noldovaNoteFile", payload: "filesGiven" }, true)
  @TestData("Runtime.bindingCalled", { name: "noldovaNoteFile", payload: "droppedFolder" }, false)
  @TestData("Runtime.bindingCalled", { name: "other", payload: "filesGiven" }, false)
  @TestData("Page.frameNavigated", {}, false)
  public readsWhetherADropGaveThePageFiles(method: string, params: object, expected: boolean): void {
    Assert.areEqual(expected, WebViewFileRule.isGiven(method, params));
  }

  @TestMethod
  public async runsNothingOutsideItsOwnWorldWhenThePageGivesNone(): Promise<void> {
    const contents = new FakeWebViewContents(41);
    const notes: string[] = [];

    await WebViewFileRule.refuseDropsOnPageAsync(contents, t => notes.push(t), "main", false);

    Assert.areEqual("Page.createIsolatedWorld", contents.debugger.methods().join(","));
    Assert.areEqual(String.empty, notes.join("|"));
  }
}
