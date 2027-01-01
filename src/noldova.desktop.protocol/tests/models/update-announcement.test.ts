/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { UpdateAnnouncement } from "@noldova/desktop.protocol";

@TestClass
export class UpdateAnnouncementTests {
  @TestMethod
  public pinsItsWireForm(): void {
    const numbered = UpdateAnnouncement.fromJson({ update: 3 });

    Assert.areEqual(3, numbered.update);
    Assert.areEqual("{\"update\":3}", JSON.stringify(numbered.toJson()));
  }

  @TestMethod
  public namesNoUpdateForARuntimeThatGivesNone(): void {
    const bare = UpdateAnnouncement.fromJson(null);

    Assert.isNull(bare.update);
    Assert.isNull(bare.toJson());
  }

  @TestMethod
  public leavesOutAFieldOfALaterVersion(): void {
    Assert.areEqual(3, UpdateAnnouncement.fromJson({ update: 3, version: "0.3.0" }).update);
  }

  @TestMethod
  public rejectsANumberThatIsMissingOrNotAPositiveInteger(): void {
    Assert.throws(() => new UpdateAnnouncement(0), ArgumentOutOfRangeException);
    Assert.throws(() => new UpdateAnnouncement(1.5), ArgumentOutOfRangeException);
    Assert.areEqual("$.update", Assert.throws(() => UpdateAnnouncement.fromJson({}), JsonException).path);
    Assert.areEqual("$.update", Assert.throws(() => UpdateAnnouncement.fromJson({ update: -1 }), JsonException).path);
  }
}
