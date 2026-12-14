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
import { WebViewInjection } from "@noldova/desktop.protocol";

@TestClass
export class WebViewInjectionTests {
  private static readonly LIMIT: number = 1_048_576;

  @TestMethod
  public pinsItsWireFormWithEitherPartLeftOut(): void {
    const forms = [{}, { styles: ".ad {}" }, { script: "void 0;" }, { styles: ".ad {}", script: "void 0;" }];

    Assert.areEqual(JSON.stringify(forms), JSON.stringify(forms.map(t => WebViewInjection.fromJson(t).toJson())));
    Assert.isNull(new WebViewInjection(null).script);
  }

  @TestMethod
  public refusesAPartOverTheLimit(): void {
    const most = "a".repeat(WebViewInjectionTests.LIMIT);

    Assert.areEqual(2 * WebViewInjectionTests.LIMIT, Object.values(new WebViewInjection(most, most).toJson()).join("").length);
    Assert.areEqual("styles", Assert.throws(() => new WebViewInjection(`${most}a`), ArgumentException).parameterName);
    Assert.areEqual("$.script", Assert.throws(() => WebViewInjection.fromJson({ script: `${most}a` }), JsonException).path);
  }
}
