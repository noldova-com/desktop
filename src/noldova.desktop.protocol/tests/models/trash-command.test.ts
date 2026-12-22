/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { TrashCommand } from "@noldova/desktop.protocol";

@TestClass
export class TrashCommandTests {
  @TestMethod
  public pinsAnItemByItsFolderAndName(): void {
    const json = "{\"call\":2,\"folder\":\"/data/notes\",\"name\":\"draft.txt\"}";

    Assert.areEqual(json, JSON.stringify(TrashCommand.fromJson(JsonReader.parse(json).toJson()).toJson()));
    Assert.areEqual("$.name", Assert.throws(() => TrashCommand.fromJson({ call: 2, folder: "/data" }), JsonException).path);
    Assert.throws(() => TrashCommand.fromJson({ call: 2, folder: "/data", name: "a", path: "/etc" }), JsonException);
  }

  @TestMethod
  public refusesACallAFolderOrANameItCannotCarry(): void {
    const parameterOf = (call: number, folder: string, name: string): string | undefined => Assert.throws(() => new TrashCommand(call, folder, name), ArgumentException).parameterName;

    Assert.areEqual("call,call", [parameterOf(0, "/data", "a"), parameterOf(1.5, "/data", "a")].join(","));
    Assert.areEqual("folder,folder", [parameterOf(1, "", "a"), parameterOf(1, "/data\0", "a")].join(","));
    Assert.areEqual("name,name", [parameterOf(1, "/data", ".."), parameterOf(1, "/data", "a/b")].join(","));
  }

  @TestMethod
  public takesOnlyASingleNameAndOnWindowsNoneThatReadsAsAPathOrAnotherName(): void {
    const names = ["draft.txt", ".hidden", "a b", "..a", "", ".", "..", "a/b", "/", "a\0b", "a\\b", "C:", "a:b", "a.", "a "];
    const takenOn = (platform: string | null): string => JSON.stringify(names.filter(t => TrashCommand.isItemName(t, platform)));

    Assert.areEqual(JSON.stringify(["draft.txt", ".hidden", "a b", "..a", "a\\b", "C:", "a:b", "a.", "a "]), takenOn("linux"));
    Assert.areEqual(takenOn("linux"), takenOn(null));
    Assert.areEqual(JSON.stringify(["draft.txt", ".hidden", "a b", "..a"]), takenOn("win32"));
  }
}
