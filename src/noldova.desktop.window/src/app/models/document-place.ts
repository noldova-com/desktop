/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { DocumentTab } from "./layout/document-tab.js";

export class DocumentPlace {
  public readonly document: string;
  public readonly instance: string;
  public readonly place: string;

  public constructor(document: string, instance: string, place: string) {
    this.document = document;
    this.instance = instance;
    this.place = place;
  }

  public get tab(): DocumentTab {
    return new DocumentTab(this.document, this.instance);
  }

  public equals(other: unknown): boolean {
    return other instanceof DocumentPlace && other.document === this.document && other.instance === this.instance && other.place === this.place;
  }
}
