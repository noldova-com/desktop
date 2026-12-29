/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { LoadedComponentService } from "../../../src/app/services/loaded-component.service";

@Component({ selector: "nol-test-loaded", template: "" })
class TestLoadedComponent {
}

describe("LoadedComponentService", () => {
  it("finds a component once its own load has ended, and none for another load or one that failed", async () => {
    const components = TestBed.inject(LoadedComponentService);
    const load = (): Promise<typeof TestLoadedComponent> => Promise.resolve(TestLoadedComponent);
    const other = (): Promise<typeof TestLoadedComponent> => Promise.resolve(TestLoadedComponent);
    const failing = (): Promise<typeof TestLoadedComponent> => Promise.reject(new Error("offline"));

    const loading = components.loadAsync(load);
    const during = components.find(load);
    const loaded = await loading;
    await expect(components.loadAsync(failing)).rejects.toThrow("offline");

    expect([during, loaded, components.find(load), components.find(other), components.find(failing)]).toEqual([null, TestLoadedComponent, TestLoadedComponent, null, null]);
  });
});
