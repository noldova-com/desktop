/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { HeldMountFixture } from "./held-mount.fixture.js";
import { OwnerlessVolumeFixture } from "./ownerless-volume.fixture.js";

@TestClass
export class OwnerlessVolumeFixtureTests {
  @TestMethod
  public async leavesItsFolderAndNamesItWhileTheVolumeStaysMountedAndRemovesItOnceItIsGone(): Promise<void> {
    const mount = new HeldMountFixture();
    const volume = await OwnerlessVolumeFixture.createAsync(mount);

    const exception = await Assert.throwsAsync(() => volume[Symbol.asyncDispose](), Error);
    const isLeft = existsSync(String(mount.device));
    mount.isHeld = false;
    await volume[Symbol.asyncDispose]();

    Assert.areEqual(`The volume is still mounted at ${volume.mountPoint}, so its folder is left in place.`, exception.message);
    Assert.areEqual(mount.unmountFailure, exception.cause);
    Assert.isTrue(isLeft);
    Assert.isFalse(existsSync(path.dirname(volume.mountPoint)));
  }

  @TestMethod
  public async unmountsAndRemovesItsFolderWhenTheMountFailsHalfway(): Promise<void> {
    const failure = new Error("The volume can't ignore ownership.");
    const mount = new HeldMountFixture(failure);
    mount.isHeld = false;

    const exception = await Assert.throwsAsync(() => OwnerlessVolumeFixture.createAsync(mount), Error);

    Assert.areEqual(failure, exception);
    Assert.isFalse(existsSync(path.dirname(path.dirname(String(mount.device)))));
  }

  @TestMethod
  public async namesBothFailuresAndLeavesItsFolderWhenTheMountFailsHalfwayAndStays(): Promise<void> {
    const failure = new Error("The volume can't ignore ownership.");
    const mount = new HeldMountFixture(failure);

    const exception = await Assert.throwsAsync(() => OwnerlessVolumeFixture.createAsync(mount), AggregateError);
    const device = String(mount.device);
    const isLeft = existsSync(device);
    await rm(path.dirname(path.dirname(device)), { recursive: true });

    Assert.areEqual(failure, exception.errors[0]);
    Assert.isTrue(exception.message.includes(path.dirname(device)), exception.message);
    Assert.isTrue(isLeft);
  }
}
