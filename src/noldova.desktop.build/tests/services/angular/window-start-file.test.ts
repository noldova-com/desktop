/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WindowStartFile } from "../../../src/services/angular/window-start-file.js";
import { SourceTreeFixture } from "../../fixtures/source-tree.fixture.js";

@TestClass
export class WindowStartFileTests {
  @TestMethod
  public async loadsTheCoreAloneAndOnlyThenTheAppsEntry(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync();
    const start = new WindowStartFile(tree.path, path.join(tree.path, "src", "sample.window.app"));

    await start.writeAsync();
    const lines = (await readFile(path.join(tree.path, "_build", "generated", "start.js"), "utf8")).split("\n");

    Assert.areEqual("../../_build/generated/start.js", start.pathFromApp);
    Assert.areEqual(JSON.stringify(["import \"@noldova/context.core\";", "await import(\"../../src/sample.window.app/src/main\");"]), JSON.stringify(lines.filter(t => t.includes("import"))));
  }
}
