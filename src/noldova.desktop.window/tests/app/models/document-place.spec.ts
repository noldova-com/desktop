/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DocumentPlace } from "../../../src/app/models/document-place";
import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { ViewPlace } from "../../../src/app/models/view-place";

describe("DocumentPlace", () => {
  it("is the same place only for the same document, instance and place", () => {
    const place = new DocumentPlace("notes.note", "1", "12");

    expect([
      place.equals(new DocumentPlace("notes.note", "1", "12")),
      place.equals(new DocumentPlace("notes.page", "1", "12")),
      place.equals(new DocumentPlace("notes.note", "2", "12")),
      place.equals(new DocumentPlace("notes.note", "1", "13")),
      place.equals(new ViewPlace("notes.note", "1", "12")),
      place.equals(new DocumentTab("notes.note", "1")),
      place.equals(undefined)
    ]).toEqual([true, false, false, false, false, false, false]);
  });

  it("names the tab of its document's instance", () => {
    expect(new DocumentPlace("notes.note", "1", "12").tab).toEqual(new DocumentTab("notes.note", "1"));
  });
});
