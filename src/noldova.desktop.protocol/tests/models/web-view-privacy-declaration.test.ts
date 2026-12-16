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
    const forms = [{ settings: true }, { partitionConnections: true }, { settings: true, partitionConnections: true }, { settings: true, script: true }, { siteUse: true }].map(t => WebViewPrivacyDeclaration.fromJson(t));

    Assert.areEqual("true false false,false true false,true true false,true false true,false false false", forms.map(t => `${t.settings} ${t.partitionConnections} ${t.script}`).join(","));
    Assert.areEqual("[{\"settings\":true},{\"partitionConnections\":true},{\"settings\":true,\"partitionConnections\":true},{\"settings\":true,\"script\":true},{\"siteUse\":true}]", JSON.stringify(forms.map(t => t.toJson())));
    Assert.areEqual("false,false,false,false,true", forms.map(t => t.siteUse).join(","));
  }

  @TestMethod
  public refusesADeclarationThatAsksForNothingOrForAScriptWithoutSettingsAndAFieldItDoesNotKnow(): void {
    Assert.areEqual("settings", Assert.throws(() => new WebViewPrivacyDeclaration(false), ArgumentException).parameterName);
    Assert.areEqual("$.settings", Assert.throws(() => WebViewPrivacyDeclaration.fromJson({}), JsonException).path);
    Assert.areEqual("script", Assert.throws(() => new WebViewPrivacyDeclaration(false, true, true), ArgumentException).parameterName);
    Assert.areEqual("$.cookies", Assert.throws(() => WebViewPrivacyDeclaration.fromJson({ settings: true, cookies: false }), JsonException).path);
  }
}
