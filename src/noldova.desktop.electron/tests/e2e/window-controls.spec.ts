/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle } from "electron";

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { expect } from "./fixtures/main-process-test.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { MediaFixture } from "./fixtures/media.fixture.ts";
import type { IPoint } from "./fixtures/off-cursor-placement.ts";
import { test } from "./fixtures/system-mouse-test.fixture.ts";
import type { SystemMouse } from "./fixtures/system-mouse.ts";
import { TitleRowFixture } from "./fixtures/title-row.fixture.ts";

function readOverlay(): boolean | null {
  return navigator.windowControlsOverlay?.visible ?? null;
}

const isMaximizedAsync = (mainProcess: MainProcessFixture): Promise<boolean> =>
  mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isMaximized() === true);

const readDifferenceAsync = (mainProcess: MainProcessFixture, wanted: Rectangle, sides: readonly (keyof Rectangle)[]): Promise<number> =>
  mainProcess.application.evaluate(({ BrowserWindow }, [expected, compared]) => {
    const bounds = BrowserWindow.getAllWindows()[0]?.getBounds();
    return bounds === undefined ? Number.MAX_VALUE : Math.max(...compared.map(t => Math.abs(bounds[t] - expected[t])));
  }, [wanted, sides] as const);

const readBoundsAsync = (mainProcess: MainProcessFixture): Promise<Rectangle> =>
  mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getBounds() ?? { x: 0, y: 0, width: 0, height: 0 });

const hasRoomForAsync = (mainProcess: MainProcessFixture, bounds: Rectangle): Promise<boolean> =>
  mainProcess.application.evaluate(({ screen }, { width, height }) => {
    const { workArea } = screen.getPrimaryDisplay();
    return width <= workArea.width && height <= workArea.height;
  }, bounds);

const keepOnTopAsync = (mainProcess: MainProcessFixture): Promise<void> =>
  mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setAlwaysOnTop(true));

const placeAsync = (mainProcess: MainProcessFixture, bounds: Rectangle): Promise<void> =>
  mainProcess.application.evaluate(({ BrowserWindow, screen }, { x, y, width, height }) => {
    const { workArea } = screen.getPrimaryDisplay();
    const last = workArea.x + workArea.width - width - x;
    BrowserWindow.getAllWindows()[0]?.setBounds({ x: Math.min(x, last), y, width, height });
  }, bounds);

const findMaximizeButtonAsync = (mainProcess: MainProcessFixture): Promise<IPoint> =>
  mainProcess.window.evaluate(() => {
    const area = navigator.windowControlsOverlay?.getTitlebarAreaRect() ?? new DOMRect();
    return { x: Math.round((area.right + innerWidth) / 2), y: Math.round(area.top + area.height / 2) };
  });

test.describe("the window controls", () => {
  test.skip(process.platform !== "win32", "Only Windows draws its window controls in a title bar overlay.");

  test("follow the window's appearance when the system switches between light and dark mode while the window is open", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await MediaFixture.emulateAsync(window, { colorScheme: "light" });
    await expect(window.locator("nol-window-row")).toBeVisible();
    await mainProcess.application.evaluate(({ BrowserWindow }) => {
      const overlays: unknown[] = [];
      const [target] = BrowserWindow.getAllWindows();
      const original = target?.setTitleBarOverlay.bind(target);
      globalThis.desktopOverlays = overlays;
      if (target !== undefined && original !== undefined)
        target.setTitleBarOverlay = options => {
          overlays.push(options);
          original(options);
        };
    });
    const readRow = (): Promise<{ color: string; symbolColor: string }> => window.locator("nol-window-row").evaluate(t => {
      const style = getComputedStyle(t);
      return { color: style.backgroundColor, symbolColor: style.color };
    });
    const lastOverlay = (): Promise<unknown> => mainProcess.application.evaluate(() => globalThis.desktopOverlays?.at(-1));
    const light = await readRow();

    await MediaFixture.emulateAsync(window, { colorScheme: "dark" });
    await expect.poll(readRow).not.toEqual(light);
    const dark = await readRow();

    await expect.poll(lastOverlay).toMatchObject(dark);
    await MediaFixture.emulateAsync(window, { colorScheme: "light" });
    await expect.poll(lastOverlay).toMatchObject(light);
    expect(await window.evaluate(readOverlay)).toBe(true);
    await mainProcess.checkpointAsync("window-controls");
  });
});

test.describe("a maximized window on Windows", () => {
  test.skip(process.platform !== "win32", "Only Windows draws the window's buttons over the page.");
  test.use({ mainProcessVariant: BuildVariantFixture.noModules, mainProcessWindowPlacement: true });

  const placed: Rectangle = { x: 20, y: 60, width: 640, height: 480 };
  const rounding = 2;
  const layoutsPart = 9;
  const size: readonly (keyof Rectangle)[] = ["width", "height"];
  const sizeAndPlace: readonly (keyof Rectangle)[] = ["x", "y", ...size];
  const readTouchControls = (mainProcess: MainProcessFixture): Promise<string> =>
    mainProcess.application.evaluate(({ app }) => app.commandLine.getSwitchValue("top-chrome-touch-ui"));
  const maximizeAsync = async (mainProcess: MainProcessFixture, mouse: SystemMouse): Promise<void> => {
    await mouse.pressAsync(await findMaximizeButtonAsync(mainProcess));
    await expect.poll(() => isMaximizedAsync(mainProcess)).toBe(true);
  };
  const byFinger = "a finger on the restore button";
  const ways: readonly (readonly [string, readonly (keyof Rectangle)[], (mainProcess: MainProcessFixture, mouse: SystemMouse) => Promise<void>])[] = [
    ["a press on the restore button", sizeAndPlace, async (mainProcess, mouse) => mouse.pressAsync(await findMaximizeButtonAsync(mainProcess))],
    [byFinger, sizeAndPlace, async (mainProcess, mouse) => mouse.tapOnWindowsAsync(await findMaximizeButtonAsync(mainProcess))],
    ["a double click on the title bar", sizeAndPlace, async (mainProcess, mouse) => {
      await mouse.pressTwiceAsync(await TitleRowFixture.findEmptyPartAsync(mainProcess.window));
    }],
    ["dragging the title bar down", size, async (mainProcess, mouse) => {
      await mouse.dragAsync(await TitleRowFixture.findEmptyPartAsync(mainProcess.window), { x: 0, y: 120 });
    }],
    ["Windows key + Down after a press on the title bar", sizeAndPlace, async (mainProcess, mouse) => {
      await mouse.pressAsync(await TitleRowFixture.findEmptyPartAsync(mainProcess.window));
      await mouse.pressWindowsKeyAndDownAsync();
    }]
  ];

  for (const scale of [1, 1.5, 2])
    test.describe(`at ${scale * 100} percent`, () => {
      test.use({ mainProcessArguments: [`--force-device-scale-factor=${scale}`] });

      for (const [name, kept, restoreAsync] of ways)
        test(`goes back by ${name}, maximized while open and opened maximized`, async ({ mainProcess, systemMouse }) => {
          const placeAndReadAsync = async (): Promise<Rectangle> => {
            await placeAsync(mainProcess, placed);
            await expect.poll(() => readDifferenceAsync(mainProcess, placed, size)).toBeLessThanOrEqual(rounding);
            return readBoundsAsync(mainProcess);
          };
          const expectRestoredAsync = async (earlier: Rectangle, sides: readonly (keyof Rectangle)[]): Promise<void> => {
            await restoreAsync(mainProcess, systemMouse);
            await expect.poll(() => isMaximizedAsync(mainProcess)).toBe(false);
            await expect.poll(() => readDifferenceAsync(mainProcess, earlier, sides)).toBeLessThanOrEqual(rounding);
          };
          await expect(mainProcess.window.locator("nol-empty-window")).toBeVisible();
          expect(await readTouchControls(mainProcess)).toBe("disabled");
          await keepOnTopAsync(mainProcess);
          const placedFirst = await placeAndReadAsync();
          expect(await systemMouse.readWindowsPartAsync(await findMaximizeButtonAsync(mainProcess))).toBe(layoutsPart);
          await maximizeAsync(mainProcess, systemMouse);
          expect(await systemMouse.readWindowsPartAsync(await findMaximizeButtonAsync(mainProcess))).toBe(layoutsPart);

          await test.step("maximized while open", () => expectRestoredAsync(placedFirst, kept));

          const placedAgain = await placeAndReadAsync();
          const hasRoom = await hasRoomForAsync(mainProcess, placedAgain);
          await maximizeAsync(mainProcess, systemMouse);
          await mainProcess.reopenAsync();
          await expect.poll(() => mainProcess.isVisibleAsync()).toBe(true);
          await expect(mainProcess.window.locator("nol-empty-window")).toBeVisible();
          await expect.poll(() => isMaximizedAsync(mainProcess)).toBe(true);
          await keepOnTopAsync(mainProcess);

          await test.step("opened maximized", async step => {
            step.skip(name === byFinger && !hasRoom,
              "On so small a screen the window goes back to right under the finger, and Windows sends the finger's mouse release to its close button.");
            await expectRestoredAsync(placedAgain, hasRoom ? kept : size);
          });
        });
    });

  test.describe("whose own command line asks for the engine's touch controls", () => {
    test.use({ mainProcessArguments: ["--top-chrome-touch-ui=enabled"] });

    test("keeps them, with the restore button off, which shows that the engine still reads the switch", async ({ mainProcess, systemMouse }) => {
      await expect(mainProcess.window.locator("nol-empty-window")).toBeVisible();
      await placeAsync(mainProcess, placed);
      await expect.poll(() => readDifferenceAsync(mainProcess, placed, size)).toBeLessThanOrEqual(rounding);
      await systemMouse.pressAsync(await findMaximizeButtonAsync(mainProcess));
      await expect.poll(() => isMaximizedAsync(mainProcess)).toBe(true);
      expect(await readTouchControls(mainProcess)).toBe("enabled");

      await systemMouse.pressAsync(await findMaximizeButtonAsync(mainProcess));
      await systemMouse.pressTwiceAsync(await TitleRowFixture.findEmptyPartAsync(mainProcess.window));

      await expect.poll(() => readDifferenceAsync(mainProcess, placed, size)).toBeLessThanOrEqual(rounding);
    });
  });
});

test.describe("the window's own controls on Linux", () => {
  test.skip(process.platform !== "linux", "Only Linux draws its window controls in the page, so that no system theme image is loaded for them.");

  test("replace the title bar overlay, end the row at the window's edge, and minimize, maximize, restore and close the window", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const controls = window.locator("nol-window-controls button");
    await expect(controls).toHaveCount(3);
    await mainProcess.application.evaluate(({ BrowserWindow }) => {
      const calls: string[] = [];
      const [target] = BrowserWindow.getAllWindows();
      globalThis.desktopWindowCalls = calls;
      if (target !== undefined) {
        const [isMaximized, minimize, maximize, unmaximize, close] = [target.isMaximized.bind(target), target.minimize.bind(target), target.maximize.bind(target), target.unmaximize.bind(target), target.close.bind(target)];
        globalThis.desktopWindowRestore = () => {
          target.isMaximized = isMaximized;
          target.minimize = minimize;
          target.maximize = maximize;
          target.unmaximize = unmaximize;
          target.close = close;
        };
        target.isMaximized = () => calls.at(-1) === "maximize";
        for (const name of ["minimize", "maximize", "unmaximize", "close"] as const)
          target[name] = () => calls.push(name);
      }
    });
    const calls = (): Promise<unknown> => mainProcess.application.evaluate(() => globalThis.desktopWindowCalls);
    const sendMaximized = (isMaximized: boolean): Promise<void> => mainProcess.application.evaluate(({ BrowserWindow }, value) => {
      BrowserWindow.getAllWindows()[0]?.emit(value ? "maximize" : "unmaximize");
    }, isMaximized);
    const geometry = await window.evaluate(() => {
      const rowElement = document.querySelector<HTMLElement>("nol-window-row");
      if (rowElement === null)
        throw new Error("Nothing matches nol-window-row.");
      const row = rowElement.getBoundingClientRect();
      const boxes = [...document.querySelectorAll("nol-window-controls button")].map(t => t.getBoundingClientRect());
      return { right: boxes.at(-1)?.right, tops: boxes.map(t => t.top - row.top), heights: boxes.map(t => t.height - row.height), width: innerWidth };
    });

    await controls.nth(0).click();
    await controls.nth(1).click();
    await sendMaximized(true);
    await expect(controls.nth(1)).toHaveAttribute("aria-label", "Restore");
    await controls.nth(1).click();
    await sendMaximized(false);
    await expect(controls.nth(1)).toHaveAttribute("aria-label", "Maximize");
    await mainProcess.checkpointAsync("window-controls-linux");
    await controls.nth(2).click();

    expect(await window.evaluate(readOverlay)).not.toBe(true);
    expect(geometry).toEqual({ right: geometry.width, tops: [0, 0, 0], heights: [0, 0, 0], width: geometry.width });
    await expect.poll(calls).toEqual(["minimize", "maximize", "unmaximize", "close"]);
    await mainProcess.application.evaluate(() => globalThis.desktopWindowRestore?.());
  });

  test("outline a hovered control dashed and a focused one solid in the system's highlight under forced colors, light and dark", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const controls = window.locator("nol-window-controls button");
    await expect(controls).toHaveCount(3);
    const read = (index: number): Promise<readonly string[]> => controls.nth(index).evaluate(t => {
      const style = getComputedStyle(t);
      return [style.outlineStyle, style.outlineColor, style.outlineWidth];
    });
    for (const colorScheme of ["light", "dark"] as const) {
      await MediaFixture.emulateAsync(window, { forcedColors: "active", colorScheme });
      const highlight = await window.evaluate(() => {
        const probe = document.body.appendChild(document.createElement("span"));
        probe.style.color = "Highlight";
        const resolved = getComputedStyle(probe).color;
        probe.remove();
        return resolved;
      });
      await controls.nth(2).hover();
      const hovered = await read(2);
      await window.mouse.move(1, 1);
      await controls.nth(1).focus();
      await window.keyboard.press("Shift+Tab");
      await window.keyboard.press("Tab");
      const focused = await read(1);

      expect([hovered.slice(0, 2), focused.slice(0, 2), parseFloat(focused[2] ?? "0") > parseFloat(hovered[2] ?? "0")]).toEqual([["dashed", highlight], ["solid", highlight], true]);
    }
    await mainProcess.checkpointAsync("window-controls-linux-forced-colors");
    await MediaFixture.emulateAsync(window, { colorScheme: null, forcedColors: null });
  });
});
