/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewStateSearch } from "../../src/models/web-view-state-search.js";

@TestClass
export class WebViewStateSearchTests {
  @TestMethod
  public findsEachStateThatHoldsAMarkAlsoOneAddedLater(): void {
    const [first, second, third] = [WebViewStateSearchTests.state("from GONE"), WebViewStateSearchTests.state("from later"), WebViewStateSearchTests.state("own")];
    const search = new WebViewStateSearch();

    const none = search.find([first, second, third]);
    search.add([Buffer.from("gone")]);
    const one = search.find([first, second, third]);
    search.add([Buffer.from("gone"), Buffer.from("later")]);
    const two = search.find([first, second, third]);

    Assert.areEqual(0, none.size);
    Assert.areEqual(first, [...one].join(","));
    Assert.areEqual(`${first},${second}`, [...two].join(","));
  }

  @TestMethod
  public looksForAMarkInAStateOnlyOnceWhileTheStateStays(): void {
    const state = WebViewStateSearchTests.state("from kept");
    const mark = Buffer.from("gone");
    const search = new WebViewStateSearch([mark]);

    const counts = [search.find([state]).size];
    mark.write("kept");
    counts.push(search.find([state]).size);
    search.find([]);
    counts.push(search.find([state]).size);

    Assert.areEqual("0,0,1", counts.join(","));
  }

  private static state(text: string): string {
    return Buffer.from(text).toString("base64");
  }
}
