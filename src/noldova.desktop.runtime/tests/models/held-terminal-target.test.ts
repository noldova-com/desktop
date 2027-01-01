/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { HeldTerminalHost } from "../../src/models/held-terminal-host.js";
import { HeldTerminalList } from "../../src/models/held-terminal-list.js";
import { HeldTerminalName } from "../../src/models/held-terminal-name.js";
import { HeldTerminalRecord } from "../../src/models/held-terminal-record.js";
import { HeldTerminalStarted } from "../../src/models/held-terminal-started.js";
import { HeldTerminalTarget } from "../../src/models/held-terminal-target.js";

@TestClass
export class HeldTerminalTargetTests {
  @TestMethod
  public namesTheHostOnlyWhenOneIsMeant(): void {
    const name = new HeldTerminalName("notes", "shell-1");

    const read = HeldTerminalTarget.fromJson(new HeldTerminalTarget(name, "host-1").toJson());

    Assert.areEqual("notes shell-1 host-1", `${read.name.moduleId} ${read.name.key} ${read.hostId}`);
    Assert.isNull(HeldTerminalTarget.fromJson(new HeldTerminalTarget(name, null).toJson()).hostId);
    Assert.isNull(HeldTerminalTarget.fromJson(name.toJson()).hostId);
    for (const host of [String.empty, null, 1])
      Assert.throws(() => HeldTerminalTarget.fromJson({ ...name.toJson(), host }), JsonException);
    Assert.throws(() => HeldTerminalTarget.fromJson({ ...name.toJson(), extra: 1 }), JsonException);
  }

  @TestMethod
  public readsBackAStartAndAListWithTheirHost(): void {
    const started = new HeldTerminalStarted(7, "host-1").toJson();
    const list = new HeldTerminalList(new HeldTerminalHost("host-1", 2), [new HeldTerminalRecord("shell-1", "/bin/sh", 7, new Date(0), 80, 24, null, false)]).toJson();

    Assert.areEqual(JSON.stringify(started), JSON.stringify(HeldTerminalStarted.fromJson(started).toJson()));
    Assert.areEqual(JSON.stringify(list), JSON.stringify(HeldTerminalList.fromJson(list).toJson()));
    Assert.throws(() => HeldTerminalStarted.fromJson({ ...started, extra: 1 }), JsonException);
    Assert.throws(() => HeldTerminalList.fromJson({ ...list, extra: 1 }), JsonException);
  }
}
