/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { NotificationPost, NotificationSeverity, QualifiedName } from "@noldova/desktop.protocol";
import { type IRuntimePart, type IRuntimePartContext, RuntimeCommand } from "@noldova/desktop.runtime";

import { Resources } from "./resources.js";

export class RuntimePart implements IRuntimePart {
  public async activateAsync(context: IRuntimePartContext): Promise<void> {
    if (existsSync(path.join(context.moduleFolder, Resources.failureMarker)))
      throw new Error(Resources.failureMessage);
    const running = path.join(context.moduleFolder, Resources.workMarker);
    if (existsSync(running))
      for (const description of readFileSync(running, "utf8").split(Resources.lineBreak)) {
        const work = context.beginWork(description);
        work.signal.addEventListener(Resources.abortEvent, () => work[Symbol.dispose](), { once: true });
      }

    context.registerCommand(new RuntimeCommand(Resources.remindCommand, Resources.remindTitle, null, null, {
      handleAsync: async () => {
        context.postNotification(new NotificationPost(
          QualifiedName.parse(Resources.dueKind), null, Resources.dueTitle, Resources.dueText, NotificationSeverity.Info, null, [], null));
        return null;
      }
    }));
  }

  public async deactivateAsync(): Promise<void> {
  }
}
