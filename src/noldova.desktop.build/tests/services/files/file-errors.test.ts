/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FileErrors } from "../../../src/services/files/file-errors.js";

@TestClass
export class FileErrorsTests {
  @TestMethod
  public takesAMissingFileOrFolderAsMissing(): void {
    Assert.areEqual("true,true,false,false", ["ENOENT", "ENOTDIR", "EACCES", "EISDIR"].map(t => FileErrors.isMissing(FileErrorsTests.create(t))).join(","));
  }

  @TestMethod
  public takesAMissingFileOrOneItMayNotOpenAsUnreachable(): void {
    Assert.areEqual("true,true,true,true,false", ["ENOENT", "ENOTDIR", "EACCES", "EPERM", "EISDIR"].map(t => FileErrors.isUnreachable(FileErrorsTests.create(t))).join(","));
  }

  @TestMethod
  public takesOnlyEpermAsDenied(): void {
    Assert.areEqual("true,false,false,false", ["EPERM", "EACCES", "ENOENT", "EEXIST"].map(t => FileErrors.isDenied(FileErrorsTests.create(t))).join(","));
  }

  @TestMethod
  public takesOnlyTheCodesOfAFileAnotherProgramHoldsAsHeld(): void {
    Assert.areEqual("true,true,true,false,false,false", ["EBUSY", "EPERM", "ENOTEMPTY", "EACCES", "ENOTDIR", "ENOENT"].map(t => FileErrors.isHeld(FileErrorsTests.create(t))).join(","));
  }

  @TestMethod
  public takesOnlyEinvalFromFstatAsUnsized(): void {
    const errors = [["EINVAL", "fstat"], ["EINVAL", "open"], ["EINVAL", undefined], ["EACCES", "fstat"]].map(([code, syscall]) => Object.assign(new Error(String(code)), { code, syscall }));

    Assert.areEqual("true,false,false,false", errors.map(t => FileErrors.isUnsized(t)).join(","));
  }

  @TestMethod
  public readsAFileErrorsCodeAndSystemCall(): void {
    const error = Object.assign(new Error("EINVAL"), { code: "EINVAL", syscall: "fstat" });

    Assert.areEqual("EINVAL fstat", `${FileErrors.codeOf(error)} ${FileErrors.callOf(error)}`);
  }

  @TestMethod
  public takesNoOtherValueForAFileError(): void {
    for (const error of [new Error("no code"), Object.assign(new Error("number"), { code: 2 }), { code: "ENOENT" }, { code: "EINVAL", syscall: "fstat" }, "ENOENT", null, undefined]) {
      Assert.areEqual(String.empty, FileErrors.codeOf(error));
      Assert.isFalse(FileErrors.isMissing(error));
      Assert.isFalse(FileErrors.isUnreachable(error));
      Assert.isFalse(FileErrors.isDenied(error));
      Assert.isFalse(FileErrors.isUnsized(error));
      Assert.areEqual(String.empty, FileErrors.callOf(error));
    }
  }

  private static create(code: string): Error {
    return Object.assign(new Error(code), { code });
  }
}
