/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { KeptModuleText } from "@noldova/desktop.electron";
import { KeptText } from "@noldova/desktop.protocol";

@TestClass
export class KeptModuleTextTests {
  private static readonly TEXT: KeptText = new KeptText("plan", "Your plan", "Ship it.", true);

  @TestMethod
  public writesItsModuleWindowAndTextAndReadsThemBack(): void {
    const kept = new KeptModuleText("notes", KeptModuleTextTests.TEXT, "main");

    const json = JSON.stringify(kept.toJson());
    const read = KeptModuleText.fromJson(JSON.parse(json));

    Assert.areEqual("{\"module\":\"notes\",\"window\":\"main\",\"text\":{\"key\":\"plan\",\"name\":\"Your plan\",\"text\":\"Ship it.\",\"hasFiles\":true}}", json);
    Assert.areEqual(json, JSON.stringify(read.toJson()));
  }

  @TestMethod
  public takesTheWindowFromTheMainProcessWhenAPageSentTheText(): void {
    const kept = KeptModuleText.fromPage({ module: "notes", window: "w2", text: KeptModuleTextTests.TEXT.toJson() }, "main");

    Assert.areEqual("notes main plan", `${kept.moduleId} ${kept.windowKey} ${kept.text.key}`);
  }

  @TestMethod
  public refusesAnEntryWithAMissingOrWrongField(): void {
    const text = KeptModuleTextTests.TEXT.toJson();

    for (const value of [null, "notes", { window: "main", text }, { module: 1, window: "main", text }, { module: "notes", text }, { module: "notes", window: "main" }, { module: "notes", window: "main", text: "Ship it." }])
      Assert.throws(() => KeptModuleText.fromJson(value), JsonException);
    Assert.throws(() => KeptModuleText.fromPage({ text }, "main"), JsonException);
  }

  @TestMethod
  public isForItsOwnModuleAndKeyOnly(): void {
    const kept = new KeptModuleText("notes", KeptModuleTextTests.TEXT, "main");

    Assert.areEqual("true,false,false", [kept.isFor("notes", "plan"), kept.isFor("clock", "plan"), kept.isFor("notes", "list")].join(","));
  }
}
