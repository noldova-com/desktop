/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Fake } from "@noldova/desktop.protocol/testing";

import type { IModuleDatabase } from "../../interfaces/i-module-database.js";

export class FakeModuleDatabase extends Fake<IModuleDatabase> implements IModuleDatabase {
  public readonly read: IModuleDatabase["read"] = (...args) => this.ask("read", args, this.answers.read);
  public readonly readAll: IModuleDatabase["readAll"] = (...args) => this.ask("readAll", args, this.answers.readAll);
  public readonly readAllAsync: NonNullable<IModuleDatabase["readAllAsync"]> = (...args) => this.respondAsync("readAllAsync", args, this.answers.readAllAsync);
  public readonly run: IModuleDatabase["run"] = (...args) => this.ask("run", args, this.answers.run);
  public readonly reclaimSpaceAsync: IModuleDatabase["reclaimSpaceAsync"] = (...args) => this.respondAsync("reclaimSpaceAsync", args, this.answers.reclaimSpaceAsync);
  public readonly settleRestored: NonNullable<IModuleDatabase["settleRestored"]> = (...args) => this.ask("settleRestored", args, this.answers.settleRestored);
  public readonly findRestorableAsync: NonNullable<IModuleDatabase["findRestorableAsync"]> = (...args) =>
    this.respondAsync("findRestorableAsync", args, this.answers.findRestorableAsync);
  public readonly findCheckedBackupAsync: NonNullable<IModuleDatabase["findCheckedBackupAsync"]> = (...args) =>
    this.respondAsync("findCheckedBackupAsync", args, this.answers.findCheckedBackupAsync);
  public readonly addFunction: NonNullable<IModuleDatabase["addFunction"]> = (...args) => this.ask("addFunction", args, this.answers.addFunction);

  public get backgroundSaves(): NonNullable<IModuleDatabase["backgroundSaves"]> {
    return this.propertyOf("backgroundSaves", this.answers.backgroundSaves);
  }

  public get restoredFrom(): Date | null {
    return this.propertyOf("restoredFrom", this.answers.restoredFrom);
  }

  public transaction<T>(action: () => T & ([T] extends [PromiseLike<unknown>] ? never : unknown)): T {
    return this.answerOf("transaction", [action], this.answers.transaction)<T>(action);
  }
}
