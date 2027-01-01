/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import type { WebViewPressProof } from "../services/web-view-press-proof.js";

export class WebViewPendingLoad {
  public readonly run: (() => void) | null;
  private isForm: boolean;
  private proof: WebViewPressProof | null;

  public constructor(run: (() => void) | null, isForm: boolean = false, proof: WebViewPressProof | null = null) {
    this.run = run;
    this.isForm = isForm;
    this.proof = proof;
  }

  public get press(): WebViewPressProof | null {
    return this.proof;
  }

  public get sendsForm(): boolean {
    return this.isForm;
  }

  public dropPress(): void {
    this.proof = null;
  }

  public noteRequest(method: string | undefined): void {
    this.isForm ||= method === Resources.postMethod;
  }
}
