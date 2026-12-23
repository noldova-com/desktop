/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import "@noldova/context.core";
import { Failure, FailureCode, type QualifiedName } from "@noldova/desktop.protocol";

import { ShellSaveKind } from "../../enums/shell-save-kind.js";
import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { IShellSaves } from "../../interfaces/i-shell-saves.js";
import { ShellChange } from "../../models/shell-change.js";
import { Resources } from "../../resources.js";
import type { ShellDatabase } from "../database/shell-database.js";
import { ShellTable } from "../database/shell-table.js";

export class SecretTable {
  private readonly saves: IShellSaves;
  private readonly secrets: ShellTable<Map<string, string>>;

  public constructor(database: ShellDatabase, diagnostics: Writable) {
    this.saves = database.shellSaves;
    this.secrets = new ShellTable(Resources.secretsTable, () => new Map(database.readAll(Resources.readSecretsStatement).map(t => [
      SecretTable.keyOf(String(t[Resources.deviceColumn]), String(t[Resources.moduleColumn]), String(t[Resources.nameColumn])), String(t[Resources.valueColumn])
    ] as const)), diagnostics);
  }

  public async saveAsync(device: string, name: QualifiedName, ciphertext: string): Promise<void> {
    const secrets = this.secrets.value;
    const failure = await this.saves.saveAsync([new ShellChange(Resources.saveSecretStatement, device, name.owner, name.member, ciphertext)], ShellSaveKind.Kept);
    if (!Object.isNull(failure))
      throw new MethodFailureException(new Failure(FailureCode.Internal, Resources.formatSecretNotSaved(name.text, failure)));
    secrets.set(SecretTable.keyOf(device, name.owner, name.member), ciphertext);
  }

  public read(device: string, name: QualifiedName): string | null {
    return this.secrets.value.get(SecretTable.keyOf(device, name.owner, name.member)) ?? null;
  }

  public async removeAsync(device: string, name: QualifiedName): Promise<void> {
    const secrets = this.secrets.value;
    const failure = await this.saves.saveAsync([new ShellChange(Resources.removeSecretStatement, device, name.owner, name.member)], ShellSaveKind.Kept);
    if (!Object.isNull(failure))
      throw new MethodFailureException(new Failure(FailureCode.Internal, Resources.formatSecretNotRemoved(name.text, failure)));
    secrets.delete(SecretTable.keyOf(device, name.owner, name.member));
  }

  private static keyOf(device: string, module: string, name: string): string {
    return JSON.stringify([device, module, name]);
  }
}
