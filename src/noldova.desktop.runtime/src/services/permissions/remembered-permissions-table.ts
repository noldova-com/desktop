/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { SQLOutputValue } from "node:sqlite";

import "@noldova/context.core";

import { RememberedPermission } from "../../models/remembered-permission.js";
import { RememberedQuestion } from "../../models/remembered-question.js";
import { Resources } from "../../resources.js";
import type { ShellDatabase } from "../database/shell-database.js";

export class RememberedPermissionsTable {
  private readonly answers: Map<string, RememberedPermission> = new Map();
  private readonly unreadable: Map<string, RememberedQuestion> = new Map();

  public constructor(database: ShellDatabase) {
    for (const row of database.readAll(Resources.listRememberedPermissionsStatement))
      this.add(row);
  }

  public get list(): readonly RememberedPermission[] {
    return [...this.answers.values()];
  }

  public find(question: RememberedQuestion): RememberedPermission | undefined {
    return this.list.findLast(t => question.isAnsweredBy(t));
  }

  public replace(question: RememberedQuestion, answer: RememberedPermission | null): void {
    for (const former of this.list.filter(t => question.isAnsweredBy(t)))
      this.answers.delete(former.id);
    if (!Object.isNull(answer))
      this.answers.set(answer.id, answer);
  }

  public take(id: string): RememberedPermission | null {
    const answer = this.answers.get(id) ?? null;
    this.answers.delete(id);
    return answer;
  }

  public takeUnreadable(id: string): RememberedQuestion | null {
    const question = this.unreadable.get(id) ?? null;
    this.unreadable.delete(id);
    return question;
  }

  private add(row: Record<string, SQLOutputValue>): void {
    const id = String(row[Resources.idColumn]);
    const decision = Resources.rememberedDecisions.find(t => t === row[Resources.decisionColumn]);
    const subject = row[Resources.subjectColumn];
    const question = new RememberedQuestion(
      String(row[Resources.moduleColumn]), String(row[Resources.actionColumn]), Object.isString(subject) ? subject : null, String(row[Resources.scopeColumn]));
    if (Object.isUndefined(decision))
      this.unreadable.set(id, question);
    else
      this.answers.set(id, new RememberedPermission(id, question.module, question.action, question.subject, question.scope, decision, new Date(Number(row[Resources.rememberedColumn]))));
  }
}
