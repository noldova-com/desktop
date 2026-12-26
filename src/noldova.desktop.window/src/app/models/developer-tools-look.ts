/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import { Resources } from "../../resources.js";

export class DeveloperToolsLook {
  public readonly colors: ReadonlyMap<string, string>;
  public readonly font: string;
  public readonly codeFont: string;
  public readonly faces: readonly JsonObject[];

  public constructor(colors: ReadonlyMap<string, string>, font: string, codeFont: string, faces: readonly JsonObject[]) {
    this.colors = colors;
    this.font = font;
    this.codeFont = codeFont;
    this.faces = faces;
  }

  public static read(document: Document): DeveloperToolsLook {
    const probe = document.createElement(Resources.spanElement);
    probe.hidden = true;
    document.body.append(probe);
    try {
      const colors = new Map(Resources.developerToolsColors.map(t => [t, DeveloperToolsLook.readColor(probe, Resources.formatKitVariable(t))]));
      const font = DeveloperToolsLook.readFont(probe, Resources.formatKitVariable(Resources.interfaceFont));
      const codeFont = DeveloperToolsLook.readFont(probe, Resources.formatKitVariable(Resources.codeFont));
      return new DeveloperToolsLook(colors, font, codeFont, DeveloperToolsLook.readFaces(document, `${font} ${codeFont}`));
    }
    finally {
      probe.remove();
    }
  }

  public toJson(): JsonObject {
    return {
      [Resources.colorsField]: Object.fromEntries(this.colors),
      [Resources.fontField]: this.font,
      [Resources.codeFontField]: this.codeFont,
      [Resources.facesField]: [...this.faces]
    };
  }

  private static readColor(probe: HTMLElement, color: string): string {
    probe.style.color = Resources.formatSrgbColor(color);
    const channels = Array.from(getComputedStyle(probe).color.matchAll(Resources.colorChannelPattern),
      t => t[0] === Resources.missingColorComponent ? 0 : Math.min(1, Math.max(0, Number(t[0]))));
    const shown = channels.slice(0, Resources.colorChannels).map(t => Math.round(t * Resources.channelMaximum));
    const alpha = Math.min(1, ...channels.slice(Resources.alphaIndex));
    return alpha === 1 ? Resources.formatRgb(shown) : Resources.formatRgba(shown, Number(alpha.toFixed(Resources.alphaDigits)));
  }

  private static readFont(probe: HTMLElement, font: string): string {
    probe.style.fontFamily = font;
    return getComputedStyle(probe).fontFamily;
  }

  private static readFaces(document: Document, fonts: string): readonly JsonObject[] {
    const page = new URL(document.baseURI);
    return [...document.styleSheets].filter(t => Object.isNull(t.href) || new URL(t.href).host === page.host)
      .flatMap(sheet => [...sheet.cssRules].filter(t => t instanceof CSSFontFaceRule)
        .flatMap(t => DeveloperToolsLook.readFace(t.style, sheet.href ?? page.href)))
      .filter(t => fonts.includes(String(t[Resources.familyField])));
  }

  private static readFace(face: CSSStyleDeclaration, base: string): readonly JsonObject[] {
    const [, address] = Resources.fontAddressPattern.exec(face.getPropertyValue(Resources.fontSourceProperty)) ?? [];
    return Object.isUndefined(address) ? [] : [{
      [Resources.familyField]: face.getPropertyValue(Resources.fontFamilyProperty).replaceAll(Resources.fontNameQuote, String.empty),
      [Resources.weightField]: DeveloperToolsLook.readPlain(face, Resources.fontWeightProperty),
      [Resources.styleField]: DeveloperToolsLook.readPlain(face, Resources.fontStyleProperty),
      [Resources.addressField]: new URL(address, base).href
    }];
  }

  private static readPlain(face: CSSStyleDeclaration, name: string): string {
    const value = face.getPropertyValue(name);
    return String.isNullOrWhitespace(value) ? Resources.normalFontText : value;
  }
}
