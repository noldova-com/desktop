/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Worker } from "node:worker_threads";

import { ExceptionOptions } from "@noldova/context.exceptions";

import { BackupVerificationException } from "../../exceptions/backup-verification.exception.js";
import { Resources } from "../../resources.js";

export class BackupVerification {
  public static async verifyAsync(file: string): Promise<void> {
    const worker = new Worker(Resources.backupVerificationScript, {
      eval: true,
      workerData: { file, statement: Resources.integrityCheckStatement, column: Resources.integrityCheckColumn }
    });
    await BackupVerification.waitAsync(worker);
  }

  public static async waitAsync(worker: Worker): Promise<void> {
    const results = await new Promise<unknown>((resolve, reject) => {
      let answer: unknown;
      worker.once(Resources.messageEvent, (message: unknown) => {
        answer = message;
      });
      worker.once(Resources.errorEvent, (error: Error) => reject(new BackupVerificationException(new ExceptionOptions(error))));
      worker.once(Resources.exitEvent, (code: number) => resolve(code === 0 ? answer : null));
    });
    BackupVerification.requireVerified(results);
  }

  public static requireVerified(results: unknown): void {
    if (!Array.isArray(results) || results.length !== 1 || results[0] !== Resources.integrityOk)
      throw new BackupVerificationException();
  }
}
