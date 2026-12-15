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
import { WebViewPrivacyDeclaration } from "@noldova/desktop.protocol";

@TestClass
export class WebViewPrivacyDeclarationTests {
  @TestMethod
  public readsAndWritesWhatTheModuleAsksFor(): void {
    const forms = [{ settings: true }, { partitionConnections: true }, { settings: true, partitionConnections: true }].map(t => WebViewPrivacyDeclaration.fromJson(t));

    Assert.areEqual("true false,false true,true true", forms.map(t => `${t.settings} ${t.partitionConnections}`).join(","));
    Assert.areEqual("[{\"settings\":true},{\"partitionConnections\":true},{\"settings\":true,\"partitionConnections\":true}]", JSON.stringify(forms.map(t => t.toJson())));
  }

  @TestMethod
  public refusesADeclarationThatAsksForNothingAndAFieldItDoesNotKnow(): void {
    Assert.areEqual("settings", Assert.throws(() => new WebViewPrivacyDeclaration(false), ArgumentException).parameterName);
    Assert.areEqual("$.settings", Assert.throws(() => WebViewPrivacyDeclaration.fromJson({}), JsonException).path);
    Assert.areEqual("$.cookies", Assert.throws(() => WebViewPrivacyDeclaration.fromJson({ settings: true, cookies: false }), JsonException).path);
  }
}
