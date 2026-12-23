/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { PermissionDecision } from "../../enums/permission-decision.js";
import { ShellSaveKind } from "../../enums/shell-save-kind.js";
import { ChangesNotSavedException } from "../../exceptions/changes-not-saved.exception.js";
import type { IShellSaves } from "../../interfaces/i-shell-saves.js";
import { OwedPermission } from "../../models/owed-permission.js";
import { PermissionRevocation } from "../../models/permission-revocation.js";
import { RememberedPermission } from "../../models/remembered-permission.js";
import { RememberedQuestion } from "../../models/remembered-question.js";
import { ShellChange } from "../../models/shell-change.js";
import { Resources } from "../../resources.js";
import type { ShellDatabase } from "../database/shell-database.js";
import { ShellTable } from "../database/shell-table.js";
import { RememberedPermissionsTable } from "./remembered-permissions-table.js";

export class RememberedPermissionStore {
  private readonly saves: IShellSaves;
  private readonly createId: () => string;
  private readonly now: () => Date;
  private readonly diagnostics: Writable;
  private readonly onOwed: (owed: readonly PermissionRevocation[]) => void;
  private readonly pauseMilliseconds: number;
  private readonly table: ShellTable<RememberedPermissionsTable>;
  private readonly allowing: Map<string, Promise<string | null>> = new Map();
  private readonly owed: Map<string, OwedPermission> = new Map();
  private isEnding: boolean = false;
  private pause: NodeJS.Timeout | undefined;

  public constructor(
    database: ShellDatabase,
    createId: () => string = randomUUID,
    now: () => Date = () => new Date(),
    diagnostics: Writable = process.stderr,
    onOwed: (owed: readonly PermissionRevocation[]) => void = () => undefined,
    pauseMilliseconds: number = Resources.shellRetryPause) {
    this.saves = database.shellSaves;
    this.createId = createId;
    this.now = now;
    this.diagnostics = diagnostics;
    this.onOwed = onOwed;
    this.pauseMilliseconds = pauseMilliseconds;
    this.table = new ShellTable(Resources.rememberedPermissionsTable, () => new RememberedPermissionsTable(database), diagnostics);
  }

  public find(module: string, action: string, subject: string | null, scope: string): PermissionDecision | null {
    const question = new RememberedQuestion(module, action, subject, scope);
    const isDenied = [...this.owed.values()].some(t => !Object.isNull(t.denial) && question.isAnsweredBy(t.denial));
    return isDenied ? PermissionDecision.DeniedAlways : this.table.value.find(question)?.decision ?? null;
  }

  public findSaving(module: string, action: string, subject: string | null, scope: string): Promise<string | null> | null {
    return this.allowing.get(new RememberedQuestion(module, action, subject, scope).key) ?? null;
  }

  public remember(module: string, action: string, subject: string | null, scope: string, decision: PermissionDecision): Promise<string | null> {
    const table = this.table.value;
    const question = new RememberedQuestion(module, action, subject, scope);
    const answer = new RememberedPermission(this.createId(), module, action, subject, scope, decision, this.now());
    const changes = [
      new ShellChange(Resources.forgetMatchingPermissionsStatement, module, action, subject, scope),
      new ShellChange(Resources.rememberPermissionStatement, answer.id, module, action, subject, scope, decision, answer.remembered.getTime())
    ];
    if (decision === PermissionDecision.AllowedAlways)
      return this.allowAsync(table, question, answer, changes);
    table.replace(question, null);
    return this.owe(answer.id, new OwedPermission(question, answer, changes), this.allowing.has(question.key) ? ShellSaveKind.Kept : ShellSaveKind.Urgent);
  }

  public list(): readonly RememberedPermission[] {
    return this.table.value.list;
  }

  public forget(id: string): RememberedPermission | null {
    const table = this.table.value;
    const forgotten = table.take(id);
    const question = Object.isNull(forgotten) ? table.takeUnreadable(id) : new RememberedQuestion(forgotten.module, forgotten.action, forgotten.subject, forgotten.scope);
    if (!Object.isNull(question))
      void this.owe(id, new OwedPermission(question, null, [new ShellChange(Resources.forgetRememberedPermissionStatement, id)]), ShellSaveKind.Urgent);
    return forgotten;
  }

  public async savedAsync(): Promise<void> {
    this.retry();
    for (const failure of await Promise.all([...this.owed.values()].map(t => t.saving)))
      if (!Object.isNull(failure))
        throw new ChangesNotSavedException(failure);
  }

  public end(): void {
    this.isEnding = true;
    this.retry();
  }

  private async allowAsync(table: RememberedPermissionsTable, question: RememberedQuestion, answer: RememberedPermission, changes: readonly ShellChange[]): Promise<string | null> {
    const saving = this.saves.saveAsync(changes, ShellSaveKind.Kept);
    this.allowing.set(question.key, saving);
    const failure = await saving;
    if (this.allowing.get(question.key) === saving)
      this.allowing.delete(question.key);
    if (Object.isNull(failure)) {
      table.replace(question, answer);
      this.retry();
    }
    return failure;
  }

  private owe(id: string, owed: OwedPermission, kind: ShellSaveKind): Promise<string | null> {
    this.owed.set(id, owed);
    return this.save(id, owed, kind);
  }

  private save(id: string, owed: OwedPermission, kind: ShellSaveKind): Promise<string | null> {
    const saving = this.saves.saveAsync(owed.changes, kind).then(failure => {
      owed.saving = null;
      if (Object.isNull(failure))
        this.settle(id, owed);
      else
        this.fail(owed, failure);
      return failure;
    });
    owed.saving = saving;
    return saving;
  }

  private settle(id: string, owed: OwedPermission): void {
    this.owed.delete(id);
    const denial = owed.denial;
    if (!Object.isNull(denial))
      this.table.value.replace(owed.question, denial);
    if (owed.hasFailed)
      this.tellOwed();
  }

  private fail(owed: OwedPermission, failure: string): void {
    if (!owed.hasFailed) {
      owed.hasFailed = true;
      this.diagnostics.write(Resources.formatPermissionsOwed(failure));
      this.tellOwed();
    }
    clearTimeout(this.pause);
    if (!this.isEnding)
      this.pause = setTimeout(() => this.retry(), this.pauseMilliseconds).unref();
  }

  private tellOwed(): void {
    this.onOwed([...this.owed.values()].filter(t => t.hasFailed).map(t => new PermissionRevocation(t.question.action, t.question.subject, t.question.scope)));
  }

  private retry(): void {
    clearTimeout(this.pause);
    for (const [id, owed] of this.owed)
      if (Object.isNull(owed.saving))
        void this.save(id, owed, ShellSaveKind.Urgent);
  }
}
