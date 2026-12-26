/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";

import { DeveloperToolsLook } from "../../../src/app/models/developer-tools-look";
import { Resources } from "../../../src/resources";

describe("DeveloperToolsLook", () => {
  const added: HTMLElement[] = [];

  afterEach(() => {
    for (const element of added.splice(0))
      element.remove();
    document.documentElement.removeAttribute("style");
  });

  function addStyles(text: string, address: string | null = null): void {
    const style = document.createElement("style");
    style.textContent = text;
    document.head.append(style);
    added.push(style);
    if (!Object.isNull(address))
      Object.defineProperty(style.sheet, "href", { value: new URL(address, document.baseURI).href });
  }

  function setVariables(variables: Readonly<Record<string, string>>): void {
    for (const [name, value] of Object.entries(variables))
      document.documentElement.style.setProperty(`--nol-${name}`, value);
  }

  function facesOf(look: DeveloperToolsLook, family: string): readonly JsonValue[] {
    return look.faces.filter(t => t["family"] === family);
  }

  it("reads each color as plain red, green, blue and a part shown, whatever way the theme writes it", () => {
    setVariables({
      panel: "#102030", hover: "rgba(255, 0, 0, 0.25)", text: "color-mix(in srgb, white 50%, black)", accent: "oklch(1 0 0)", border: "color(srgb none 0 0)"
    });

    const look = DeveloperToolsLook.read(document);

    expect([...look.colors.keys()]).toEqual(Resources.developerToolsColors);
    expect(["panel", "hover", "text", "accent", "border"].map(t => look.colors.get(t))).toEqual([
      "rgb(16, 32, 48)", "rgba(255, 0, 0, 0.25)", "rgb(128, 128, 128)", "rgb(255, 255, 255)", "rgb(0, 0, 0)"
    ]);
  });

  it("reads the app's two fonts and only their files, each with its full address", () => {
    addStyles(`
      @font-face { font-family: "Garden Sans"; font-weight: 100 900; font-style: italic; src: url("/fonts/garden-sans.woff2") format("woff2"); }
      @font-face { font-family: "Garden Mono"; src: url("https://fonts.example.com/garden-mono.woff2"); }
      @font-face { font-family: "Garden Mono"; font-weight: 700; src: local("Garden Mono Bold"); }
      @font-face { font-family: "Garden Serif"; src: url("/fonts/garden-serif.woff2"); }`);
    setVariables({ "font-sans": "\"Garden Sans\", sans-serif", "font-mono": "\"Garden Mono\", monospace" });

    const look = DeveloperToolsLook.read(document);

    expect([look.font, look.codeFont]).toEqual(["\"Garden Sans\", sans-serif", "\"Garden Mono\", monospace"]);
    expect(facesOf(look, "Garden Sans")).toEqual([
      { family: "Garden Sans", weight: "100 900", style: "italic", address: new URL("/fonts/garden-sans.woff2", document.baseURI).href }
    ]);
    expect(facesOf(look, "Garden Mono")).toEqual([
      { family: "Garden Mono", weight: "normal", style: "normal", address: "https://fonts.example.com/garden-mono.woff2" }
    ]);
    expect(facesOf(look, "Garden Serif")).toEqual([]);
  });

  it("reads fonts of a style sheet the app serves, whose files stand beside it, and leaves out a sheet from elsewhere", () => {
    addStyles("@font-face { font-family: \"Garden Sans\"; src: url(\"garden-sans.woff2\"); }", "/styles/app.css");
    addStyles("@font-face { font-family: \"Garden Sans\"; src: url(\"far.woff2\"); }", "https://fonts.example.com/far.css");
    setVariables({ "font-sans": "\"Garden Sans\"" });

    expect(facesOf(DeveloperToolsLook.read(document), "Garden Sans"))
      .toEqual([{ family: "Garden Sans", weight: "normal", style: "normal", address: new URL("/styles/garden-sans.woff2", document.baseURI).href }]);
  });

  it("leaves nothing in the window, and gives everything as JSON", () => {
    const before = document.body.childElementCount;
    const look = new DeveloperToolsLook(new Map([["panel", "rgb(1, 2, 3)"]]), "serif", "monospace",
      [{ family: "Garden", weight: "normal", style: "normal", address: "https://example.com/garden.woff2" }]);

    DeveloperToolsLook.read(document);

    expect(document.body.childElementCount).toBe(before);
    expect(look.toJson()).toEqual({
      colors: { panel: "rgb(1, 2, 3)" }, font: "serif", codeFont: "monospace",
      faces: [{ family: "Garden", weight: "normal", style: "normal", address: "https://example.com/garden.woff2" }]
    });
  });
});
