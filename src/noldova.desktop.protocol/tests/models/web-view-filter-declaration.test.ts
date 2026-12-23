/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewFilterDeclaration } from "@noldova/desktop.protocol";

@TestClass
export class WebViewFilterDeclarationTests {
  @TestMethod
  public readsAndWritesWhatTheFilterDoes(): void {
    const forms = [{ requests: true }, { inject: true }, { requests: true, inject: true }, { requests: false, inject: true }, { pages: true }].map(t => WebViewFilterDeclaration.fromJson(t));

    Assert.areEqual("true false,false true,true true,false true,false false", forms.map(t => `${t.requests} ${t.inject}`).join(","));
    Assert.areEqual("false,false,false,false,true", forms.map(t => t.pages).join(","));
    Assert.areEqual("[{\"requests\":true},{\"inject\":true},{\"requests\":true,\"inject\":true},{\"inject\":true},{\"pages\":true}]", JSON.stringify(forms.map(t => t.toJson())));
  }

  @TestMethod
  public refusesAFilterThatDoesNothingAndAFieldItDoesNotKnow(): void {
    Assert.areEqual("requests", Assert.throws(() => new WebViewFilterDeclaration(false), ArgumentException).parameterName);
    Assert.areEqual("$.requests", Assert.throws(() => WebViewFilterDeclaration.fromJson({}), JsonException).path);
    Assert.areEqual("$.block", Assert.throws(() => WebViewFilterDeclaration.fromJson({ requests: true, block: [] }), JsonException).path);
  }
}
