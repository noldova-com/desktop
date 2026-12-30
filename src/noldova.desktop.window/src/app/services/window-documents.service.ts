/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { Injectable, inject } from "@angular/core";

@Injectable({ providedIn: "root" })
export class WindowDocumentsService {
  private readonly documents: Document[] = [inject(DOCUMENT)];
  private readonly listening: Map<AbortController, (document: Document, signal: AbortSignal) => void> = new Map();

  public add(document: Document): void {
    this.documents.push(document);
    for (const [listening, listen] of this.listening)
      listen(document, listening.signal);
  }

  public follow(listen: (document: Document, signal: AbortSignal) => void): () => void {
    const listening = new AbortController();
    this.listening.set(listening, listen);
    for (const document of this.documents)
      listen(document, listening.signal);
    return () => {
      this.listening.delete(listening);
      listening.abort();
    };
  }
}
