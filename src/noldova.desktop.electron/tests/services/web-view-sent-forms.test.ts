/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IWindowOpenBody } from "../../src/interfaces/i-window-open-body.js";
import { WebViewSentForms } from "../../src/services/web-view-sent-forms.js";

@TestClass
export class WebViewSentFormsTests {
  private static readonly URL: string = "http://127.0.0.1:1455/callback";
  private static readonly TYPE: string = "application/x-www-form-urlencoded";

  @TestMethod
  @TestData("without a boundary", undefined, "application/x-www-form-urlencoded")
  @TestData("with a boundary", "--a", "application/x-www-form-urlencoded; boundary=--a")
  public givesAFormOnceForItsOwnAddress(_name: string, boundary: string | undefined, contentType: string): void {
    const forms = new WebViewSentForms();
    const id = String(WebViewSentFormsTests.keep(forms, { contentType: WebViewSentFormsTests.TYPE, data: [WebViewSentFormsTests.part("a=1")], ...Object.isUndefined(boundary) ? {} : { boundary } }));

    const elsewhere = [forms.take("1", WebViewSentFormsTests.URL, 0), forms.take(id, `${WebViewSentFormsTests.URL}/`, 0)];
    const form = forms.take(id, WebViewSentFormsTests.URL, 60_000);

    Assert.areEqual("null,null", elsewhere.map(String).join(","));
    Assert.areEqual(`${contentType} a=1`, `${form?.form?.contentType} ${form?.form?.body.map(t => new TextDecoder().decode(t)).join("|")}`);
    Assert.isNull(forms.take(id, WebViewSentFormsTests.URL, 60_000));
  }

  @TestMethod
  public keepsNoFileNoLargeFormAndOnlyTheNewestOnes(): void {
    const forms = new WebViewSentForms();
    const large = new Uint8Array(1_048_576);
    const refused = [
      undefined, null,
      { contentType: WebViewSentFormsTests.TYPE, data: [WebViewSentFormsTests.part("a=1"), { type: "file" }] },
      { contentType: WebViewSentFormsTests.TYPE, data: [{ type: "rawData" }] },
      { contentType: WebViewSentFormsTests.TYPE, data: [{ type: "rawData", bytes: large }, WebViewSentFormsTests.part("a")] }
    ].map(t => WebViewSentFormsTests.keep(forms, t));
    const kept = Array.from({ length: 6 }, () => String(WebViewSentFormsTests.keep(forms, { contentType: WebViewSentFormsTests.TYPE, data: [{ type: "rawData", bytes: large }] })));

    const taken = kept.map(t => !Object.isNull(forms.take(t, WebViewSentFormsTests.URL, 0)));

    Assert.areEqual("null,null,null,null,null", refused.map(String).join(","));
    Assert.areEqual("false,true,true,true,true,true", taken.join(","));
  }

  @TestMethod
  @TestData(true, "a login and a form")
  @TestData(false, "a login")
  public givesAnAddressWithItsLoginOnceToTheTabThatOpensIt(sendsForm: boolean, expected: string): void {
    const forms = new WebViewSentForms();
    const [first, second] = ["first", "second"].map(t => `http://${t}:word@127.0.0.1/`);
    const keep = (loginUrl: string | undefined): string => String(forms.keep({ url: WebViewSentFormsTests.URL, referrer: { url: String.empty }, ...Object.isUndefined(loginUrl) ? {} : { loginUrl },
      postBody: { contentType: WebViewSentFormsTests.TYPE, data: [WebViewSentFormsTests.part("a=1")] } }, 0, sendsForm));
    const ids = [keep(first), keep(second)];

    const taken = ids.toReversed().map(t => forms.take(t, WebViewSentFormsTests.URL, 0));

    Assert.areEqual([second, first].join(","), taken.map(t => t?.loginUrl).join(","));
    Assert.areEqual(expected, Object.isNull(taken[0]?.form ?? null) ? "a login" : "a login and a form");
    Assert.areEqual("null,null", ids.map(t => String(forms.take(t, WebViewSentFormsTests.URL, 0))).join(","));
    Assert.areEqual(sendsForm, keep(undefined) !== "null");
  }

  @TestMethod
  public forgetsAFormNoTabTookWithinAMinute(): void {
    const forms = new WebViewSentForms();
    const body = { contentType: WebViewSentFormsTests.TYPE, data: [WebViewSentFormsTests.part("a=1")] };
    const old = String(WebViewSentFormsTests.keep(forms, body));
    const next = String(WebViewSentFormsTests.keep(forms, body, 60_001));

    const taken = [old, next].map(t => !Object.isNull(forms.take(t, WebViewSentFormsTests.URL, 60_001)));
    const late = forms.take(String(WebViewSentFormsTests.keep(forms, body, 60_001)), WebViewSentFormsTests.URL, 120_002);

    Assert.areEqual("false,true", taken.join(","));
    Assert.isNull(late);
  }

  private static keep(forms: WebViewSentForms, postBody: IWindowOpenBody | null | undefined, now: number = 0): string | null {
    return forms.keep({ url: WebViewSentFormsTests.URL, referrer: { url: String.empty }, ...Object.isUndefined(postBody) ? {} : { postBody } }, now);
  }

  private static part(text: string): { readonly type: string; readonly bytes: Uint8Array } {
    return { type: "rawData", bytes: new TextEncoder().encode(text) };
  }
}
