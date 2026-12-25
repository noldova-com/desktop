/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import type { ModuleDeclaration } from "../../models/module-declaration.js";
import { Resources } from "../../resources.js";

export class ModuleStopNotice {
  private readonly declaration: ModuleDeclaration;
  private readonly diagnostics: Writable;
  private readonly startedAt: number = performance.now();
  private readonly timer: NodeJS.Timeout;
  private isWritten: boolean = false;

  public constructor(declaration: ModuleDeclaration, diagnostics: Writable, limit: number) {
    this.declaration = declaration;
    this.diagnostics = diagnostics;
    this.timer = setTimeout(() => {
      this.isWritten = true;
      this.diagnostics.write(Resources.formatModuleStopWaiting(declaration.id, declaration.version, limit));
    }, limit);
  }

  public [Symbol.dispose](): void {
    clearTimeout(this.timer);
    if (this.isWritten)
      this.diagnostics.write(Resources.formatModuleStopEnded(this.declaration.id, this.declaration.version, Math.round(performance.now() - this.startedAt)));
  }
}
