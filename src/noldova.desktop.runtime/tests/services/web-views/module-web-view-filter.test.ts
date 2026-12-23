/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewCutAddress, WebViewDocument, WebViewInjection, WebViewRequest, WebViewResourceType, WebViewVerdict } from "@noldova/desktop.protocol";

import type { IWebViewFilter } from "../../../src/interfaces/i-web-view-filter.js";
import { ModuleWebViewFilter } from "../../../src/services/web-views/module-web-view-filter.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class ModuleWebViewFilterTests {
  private static readonly REQUEST: WebViewRequest = new WebViewRequest("1", "https://ads.example/ad.js", WebViewResourceType.Script, "https://example.com");
  private static readonly DOCUMENT: WebViewDocument = new WebViewDocument("1", "https://example.com/");
  private static readonly TIMEOUT: number = 20;

  @TestMethod
  public async answersTheFiltersVerdictGivenAtOnceOrAsAPromise(): Promise<void> {
    const diagnostics = new TextOutputFixture();
    const asked: string[] = [];
    const atOnce = ModuleWebViewFilterTests.create({
      judge: t => {
        asked.push(t.url);
        return WebViewVerdict.Block;
      }
    }, diagnostics);
    const later = ModuleWebViewFilterTests.create({ judge: () => Promise.resolve(WebViewVerdict.Block) }, diagnostics);

    const verdicts = [await atOnce.judgeAsync(ModuleWebViewFilterTests.REQUEST), await later.judgeAsync(ModuleWebViewFilterTests.REQUEST)];

    Assert.areEqual("Block,Block", verdicts.join(","));
    Assert.areEqual("https://ads.example/ad.js", asked.join(","));
    Assert.areEqual(String.empty, diagnostics.text);
  }

  @TestMethod
  public async allowsARequestWhoseFilterThrowsAnswersSomethingElseOrIsTooSlowAndLogsItOnceUntilItAnswers(): Promise<void> {
    const diagnostics = new TextOutputFixture();
    const answers: (() => WebViewVerdict | Promise<WebViewVerdict>)[] = [
      () => {
        throw new Error("No lists.");
      },
      () => JSON.parse("\"block\""),
      () => WebViewVerdict.Block,
      () => JSON.parse("\"block\""),
      () => WebViewVerdict.Allow,
      () => new Promise(() => undefined)
    ];
    const filter = ModuleWebViewFilterTests.create({ judge: () => (answers.shift() ?? (() => WebViewVerdict.Block))() }, diagnostics);
    const verdicts: (WebViewVerdict | WebViewCutAddress)[] = [];

    for (let index = 0; index < 6; index++)
      verdicts.push(await filter.judgeAsync(ModuleWebViewFilterTests.REQUEST));

    const failed = (reason: string): string => `The web view filter of the module notes failed, so its views' requests are allowed until it answers again: ${reason}\n`;
    Assert.areEqual("Allow,Allow,Block,Allow,Allow,Allow", verdicts.join(","));
    Assert.areEqual([failed("Error: No lists."), failed("RuntimeException: A web view filter answers Allow, Block, or the request's address without some of its query parameters."), failed("WebViewFailureException: The web view call failed: TimedOut.")].join(String.empty), diagnostics.text);
  }

  @TestMethod
  public async answersACutOfTheRequestsAddressAndAllowsAnyOtherAddress(): Promise<void> {
    const diagnostics = new TextOutputFixture();
    const request = new WebViewRequest("1", "https://example.com/?a=1&b=2", WebViewResourceType.Page, "https://example.com");
    const addresses = ["https://example.com/?b=2", "https://example.net/?b=2"];
    const filter = ModuleWebViewFilterTests.create({ judge: () => new WebViewCutAddress(addresses.shift() ?? String.empty) }, diagnostics);

    const verdicts = [await filter.judgeAsync(request), await filter.judgeAsync(request)];

    Assert.areEqual("[{\"url\":\"https://example.com/?b=2\"},\"Allow\"]", JSON.stringify(verdicts));
    Assert.areEqual("The web view filter of the module notes failed, so its views' requests are allowed until it answers again: RuntimeException: A web view filter answers Allow, Block, or the request's address without some of its query parameters.\n", diagnostics.text);
  }

  @TestMethod
  public async givesTheInjectionTheFilterAnswersOrNoneFromOneThatInjectsNothing(): Promise<void> {
    const diagnostics = new TextOutputFixture();
    const answers = [new WebViewInjection(".ad {}", "void 0;"), null];
    const filter = ModuleWebViewFilterTests.create({ judge: () => WebViewVerdict.Allow, injectAsync: () => Promise.resolve(answers.shift() ?? null) }, diagnostics);
    const without = ModuleWebViewFilterTests.create({ judge: () => WebViewVerdict.Allow }, diagnostics);

    const injections = [await filter.injectAsync(ModuleWebViewFilterTests.DOCUMENT), await filter.injectAsync(ModuleWebViewFilterTests.DOCUMENT), await without.injectAsync(ModuleWebViewFilterTests.DOCUMENT)];

    Assert.areEqual("[{\"styles\":\".ad {}\",\"script\":\"void 0;\"},null,null]", JSON.stringify(injections.map(t => t?.toJson() ?? null)));
    Assert.areEqual(String.empty, diagnostics.text);
  }

  @TestMethod
  public async givesNoInjectionWhenTheFilterFailsOrIsTooSlowAndLogsItOnceUntilItAnswers(): Promise<void> {
    const diagnostics = new TextOutputFixture();
    const answers: (() => Promise<WebViewInjection | null>)[] = [
      () => Promise.reject(new Error("No lists.")),
      () => Promise.reject(new Error("Still none.")),
      () => Promise.resolve(null),
      () => new Promise(() => undefined)
    ];
    const filter = ModuleWebViewFilterTests.create({ judge: () => WebViewVerdict.Allow, injectAsync: () => (answers.shift() ?? (() => Promise.resolve(null)))() }, diagnostics);
    const injections: (WebViewInjection | null)[] = [];

    for (let index = 0; index < 4; index++)
      injections.push(await filter.injectAsync(ModuleWebViewFilterTests.DOCUMENT));

    const failed = (reason: string): string => `The web view filter of the module notes gave no injection, so its views' pages load without one until it does: ${reason}\n`;
    Assert.isTrue(injections.every(t => Object.isNull(t)));
    Assert.areEqual(`${failed("Error: No lists.")}${failed("WebViewFailureException: The web view call failed: TimedOut.")}`, diagnostics.text);
  }

  private static create(filter: IWebViewFilter, diagnostics: TextOutputFixture): ModuleWebViewFilter {
    return new ModuleWebViewFilter("notes", filter, diagnostics, ModuleWebViewFilterTests.TIMEOUT, ModuleWebViewFilterTests.TIMEOUT);
  }
}
