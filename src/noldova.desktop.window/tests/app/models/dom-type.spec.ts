/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DomType } from "../../../src/app/models/dom-type";

describe("DomType", () => {
  it("knows an object of the page's window and of another window by its class and the classes above it", () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const other = frame.contentDocument?.createElement("a");

    const answers = [document.createElement("a"), other].map(t => [DomType.is(t, HTMLAnchorElement), DomType.is(t, Element), DomType.is(t, HTMLInputElement)]);
    const isForeign = !(other instanceof Element);
    frame.remove();

    expect(answers).toEqual([[true, true, false], [true, true, false]]);
    expect(isForeign).toBe(true);
    expect([null, undefined, "a"].map(t => DomType.is(t, Element))).toEqual([false, false, false]);
  });
});
