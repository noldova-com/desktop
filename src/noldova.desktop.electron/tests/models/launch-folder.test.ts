/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { LaunchFolder } from "../../src/models/launch-folder.js";

@TestClass
export class LaunchFolderTests {
  @TestMethod
  public readsOnlyStringsFromAListOfFiles(): void {
    Assert.areEqual(0, LaunchFolder.filesOf({ files: "Trip.html" }).length);
    Assert.areEqual("Trip.html,Map.htm", LaunchFolder.filesOf({ files: ["Trip.html", 2, null, "Map.htm"] }).join(","));
  }

  @TestMethod
  public readsBackTheStartFolderItWrites(): void {
    const json = new LaunchFolder("/home/person/work").toJson();

    Assert.areEqual("{\"startFolder\":\"/home/person/work\"}", JSON.stringify(json));
    Assert.areEqual("/home/person/work", LaunchFolder.read(json));
  }

  @TestMethod
  @TestData(undefined)
  @TestData(null)
  @TestData("/home/person/work")
  @TestData([])
  public readsNoFolderFromDataThatIsNoObject(value: unknown): void {
    Assert.isNull(LaunchFolder.read(value));
  }

  @TestMethod
  public readsNoFolderThatIsMissingBlankOrNoText(): void {
    Assert.areEqual("null|null|null", [{}, { startFolder: "" }, { startFolder: 3 }].map(t => String(LaunchFolder.read(t))).join("|"));
  }
}
