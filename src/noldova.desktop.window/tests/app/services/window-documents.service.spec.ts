/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { WindowDocumentsService } from "../../../src/app/services/window-documents.service";

describe("WindowDocumentsService", () => {
  it("has a listener follow the page and every document added before and after it, until it stops", () => {
    const service = TestBed.inject(WindowDocumentsService);
    const documents = ["early", "late", "last"].map(t => document.implementation.createHTMLDocument(t));
    const followed: Document[] = [];
    let heard = 0;
    const [early, late, last] = documents;
    if (early === undefined || late === undefined || last === undefined)
      throw new Error("The documents were not made.");

    service.add(early);
    const stop = service.follow((t, signal) => {
      followed.push(t);
      t.addEventListener("custom", () => heard += 1, { signal });
    });
    service.add(late);
    for (const each of [document, early, late])
      each.dispatchEvent(new Event("custom"));
    stop();
    service.add(last);
    for (const each of [document, ...documents])
      each.dispatchEvent(new Event("custom"));

    expect(followed).toEqual([document, early, late]);
    expect(heard).toBe(3);
  });
});
