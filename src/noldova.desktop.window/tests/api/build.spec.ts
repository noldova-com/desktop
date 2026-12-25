/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type IProductTitleBar, WindowApplication, WindowPartSource } from "@noldova/desktop.window/build";

import { WindowApplication as SourceWindowApplication } from "../../src/app/models/window-application";
import { WindowPartSource as SourceWindowPartSource } from "../../src/app/models/window-part-source";

describe("the window's build entry", () => {
  it("publishes what the app's entry starts the window with and what the build's generated window parts are made of", () => {
    expect([WindowApplication, WindowPartSource]).toEqual([SourceWindowApplication, SourceWindowPartSource]);
  });

  it("takes title bar settings that leave out the tab style, the Panel actions, the left dock's button and the navigation", () => {
    const titleBar: IProductTitleBar = { name: "Notes", icon: null, documentTabs: true };

    expect([titleBar.tabStyle, titleBar.panelActions, titleBar.leftDock, titleBar.navigation]).toEqual([undefined, undefined, undefined, undefined]);
  });
});
