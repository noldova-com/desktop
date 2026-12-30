/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import { Resources } from "../src/resources.js";
import { DeveloperToolsPreloadFixture } from "./fixtures/developer-tools-preload.fixture.js";

interface IDockDouble {
  readonly closeButton: { readonly isVisible: boolean };
  canDock(): boolean;
  dockSide(): string;
  setDockSide(side: string): void;
}

@TestClass
export class DeveloperToolsPreloadTests {
  private static readonly LOADED: string = JSON.stringify({ id: 1, method: "loadCompleted" });
  private static readonly KIT: string = `const dock = { closeButton: { isVisible: false, setVisible(isVisible) { this.isVisible = isVisible; } }, canDock: () => false,
    dockSide: () => "undocked", setDockSide: () => { throw new Error("the page docked itself"); } };
    exports.DockController = { DockController: { instance: () => dock } };`;

  @TestMethod
  public addsTheAppsFontsToTheToolsBeforeTheyDraw(): void {
    const preload = new DeveloperToolsPreloadFixture();

    preload.load([{ family: "Garden Sans", weight: "100 900", style: "normal", bytes: new Uint8Array([1, 2]) },
      { family: "Garden Mono", weight: "700", style: "italic", bytes: new Uint8Array([3]) }]);

    Assert.areEqual(Resources.developerToolsFontsChannel, preload.asked.join(","));
    Assert.areEqual("Garden Sans 1/2 100 900 normal,Garden Mono 3 700 italic", preload.added.join(","));
    Assert.areEqual(2, preload.loads);
  }

  @TestMethod
  public async refusesEachLoadTheToolsAskForAndPassesEverythingElseOn(): Promise<void> {
    const preload = new DeveloperToolsPreloadFixture();
    const command = (id: number, method: string, more: Readonly<Record<string, string>> = {}): string =>
      JSON.stringify({ id, method: "dispatchProtocolMessage", params: [JSON.stringify({ id: id * 10, method, params: { url: "https://example.com/app.js.map" }, ...more })] });
    const passed = [JSON.stringify({ id: 1, method: "bringToFront" }), JSON.stringify({ id: 2, method: "setPreference", params: ["loadNetworkResource", "true"] }),
      command(3, "Page.reload"), command(4, "Runtime.evaluate", { expression: "loadNetworkResource()" })];

    preload.load([], [...passed, JSON.stringify({ id: 5, method: "loadNetworkResource", params: ["https://example.com/app.js.map", "", 1] }),
      command(6, "Network.loadNetworkResource"), command(7, "Network.loadNetworkResource", { sessionId: "frame" })]);
    await Promise.resolve();

    const error = { code: -32000, message: "The developer tools load nothing from the network." };
    Assert.areEqual(passed.join("\n"), preload.sent.join("\n"));
    Assert.areEqual(["5 {\"statusCode\":403}", JSON.stringify({ id: 60, error }), JSON.stringify({ id: 70, sessionId: "frame", error })].join("\n"), preload.answers.join("\n"));
  }

  @TestMethod
  public addsNothingForAnAnswerThatIsNoListOrAnEntryThatIsNoFont(): void {
    const font = { family: "Garden Sans", weight: "400", style: "normal", bytes: new Uint8Array([1]) };
    const answers: readonly unknown[] = [null, "fonts", [null, "font", {}, { family: "Garden" },
      { family: "Garden", weight: "400" }, { family: "Garden", weight: "400", style: "normal" }],
      [{ ...font, family: 1 }, { ...font, weight: 400 }, { ...font, style: null }, { ...font, bytes: "bytes" }]];

    const added = answers.map(answer => {
      const preload = new DeveloperToolsPreloadFixture();
      preload.load(answer);
      return preload.added.length;
    });

    Assert.areEqual("0,0,0,0", added.join(","));
  }

  @TestMethod
  public async offersThePlacesInTheToolsOwnMenuAndTellsTheChoice(): Promise<void> {
    await DeveloperToolsPreloadTests.withKitAsync(DeveloperToolsPreloadTests.KIT, async (preload, readAsync) => {
      preload.send(DeveloperToolsPreloadTests.LOADED);
      const dock = await readAsync();
      preload.tell(Resources.developerToolsDockShownChannel, "bottom");
      const shown = `${dock?.canDock()} ${dock?.dockSide()} ${dock?.closeButton.isVisible}`;

      dock?.setDockSide("right");
      preload.tell(Resources.developerToolsDockShownChannel, "undocked");

      Assert.areEqual("true bottom true", shown);
      Assert.areEqual(`${Resources.developerToolsDockChannel} right`, preload.told.join(","));
      Assert.areEqual("undocked false", `${dock?.dockSide()} ${dock?.closeButton.isVisible}`);
      preload.tell(Resources.developerToolsDockShownChannel, "right");
      globalThis.dispatchEvent(new Event("desktop-dock-shown"));
      const again = await readAsync();
      Assert.areEqual("true right true", `${again === dock} ${dock?.dockSide()} ${dock?.closeButton.isVisible}`);
      Assert.areEqual(DeveloperToolsPreloadTests.LOADED, preload.sent.join(","));
    });
  }

  @TestMethod
  public asksToCloseInsteadOfClosingItsOwnPage(): void {
    const preload = new DeveloperToolsPreloadFixture();
    preload.open([]);
    try {
      preload.send(JSON.stringify({ id: 1, method: "closeWindow" }));
      preload.send(JSON.stringify({ id: 2, method: "setPreference", params: ["closeWindow", "true"] }));
    }
    finally {
      preload.close();
    }

    Assert.areEqual(`${Resources.developerToolsDockChannel} ${Resources.closedEvent}`, preload.told.join(","));
    Assert.areEqual(1, preload.sent.length);
  }

  @TestMethod
  public async leavesToolsWithoutAKnownDockAsTheyAre(): Promise<void> {
    for (const kit of ["exports.Other = {};", "exports.DockController = {};", "throw new Error(\"changed\");"])
      await DeveloperToolsPreloadTests.withKitAsync(kit, async (preload, readAsync) => {
        preload.send(DeveloperToolsPreloadTests.LOADED);
        const dock = await readAsync();
        preload.tell(Resources.developerToolsDockShownChannel, "bottom");

        Assert.isNull(dock);
        Assert.areEqual(DeveloperToolsPreloadTests.LOADED, preload.sent.join(","));
      });
  }

  private static async withKitAsync(kit: string, run: (preload: DeveloperToolsPreloadFixture, readAsync: () => Promise<IDockDouble | null>) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-developer-tools-");
    const preload = new DeveloperToolsPreloadFixture();
    try {
      const file = join(folder, "ui", "legacy", "legacy.js");
      await mkdir(join(folder, "ui", "legacy"), { recursive: true });
      await writeFile(file, kit);
      preload.address = pathToFileURL(join(folder, "devtools_app.html")).href;
      preload.open([]);
      await run(preload, async () => {
        await (Reflect.get(globalThis, "desktopOfferDocks") as () => Promise<void>)();
        const loaded = await import(pathToFileURL(file).href).catch(() => null) as { readonly DockController?: { readonly DockController?: { instance(): IDockDouble } } } | null;
        return loaded?.DockController?.DockController?.instance() ?? null;
      });
    }
    finally {
      preload.close();
      await rm(folder, { recursive: true, force: true });
    }
  }
}
