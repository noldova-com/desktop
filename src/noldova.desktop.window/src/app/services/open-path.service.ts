/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler, Injectable, inject } from "@angular/core";

import { PathNotOpenedException } from "../exceptions/path-not-opened.exception.js";
import { PathOpenerTakenException } from "../exceptions/path-opener-taken.exception.js";
import { PathOpenerWithdrawnException } from "../exceptions/path-opener-withdrawn.exception.js";
import { PathOpener } from "../models/path-opener.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class OpenPathService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private opener: PathOpener | null = null;
  private isTaken: boolean = false;

  public register(moduleId: string, open: (path: string) => void): () => void {
    if (!Object.isNull(this.opener))
      throw new PathOpenerTakenException();
    const opener = new PathOpener(moduleId, open);
    this.opener = opener;
    return () => {
      if (this.opener === opener)
        this.opener = null;
    };
  }

  public async takeAsync(): Promise<void> {
    if (this.isTaken)
      return;
    this.isTaken = true;
    const asked = this.opener;
    const path = await this.bridge.takeOpenPathAsync(!Object.isNull(asked));
    const opener = this.opener;
    if (Object.isNull(path))
      return;
    if (Object.isNull(opener)) {
      if (!Object.isNull(asked))
        this.errors.handleError(new PathNotOpenedException(asked.moduleId, new PathOpenerWithdrawnException(path)));
      return;
    }
    try {
      opener.open(path);
    }
    catch (error) {
      this.errors.handleError(new PathNotOpenedException(opener.moduleId, error));
    }
  }
}
