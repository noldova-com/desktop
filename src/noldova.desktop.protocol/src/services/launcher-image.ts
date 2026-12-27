/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../resources.js";

export class LauncherImage {
  public static isWhole(url: string): boolean {
    if (url.length > Resources.launcherImageLengthLimit || !url.startsWith(Resources.launcherImageStart) || !Resources.webViewIconPattern.test(url))
      return false;
    const bytes = LauncherImage.decode(url.slice(url.indexOf(Resources.launcherImageDataMark) + 1));
    return bytes.length <= Resources.launcherImageByteLimit && LauncherImage.hasWholeChunks(bytes);
  }

  private static decode(text: string): readonly number[] {
    const bytes: number[] = [];
    let held = 0;
    let bits = 0;
    for (const character of text.replace(Resources.base64PaddingPattern, String.empty)) {
      held = (held << 6 | Resources.base64Alphabet.indexOf(character)) & 0x3fff;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        bytes.push(held >> bits & 0xff);
      }
    }
    return bytes;
  }

  private static hasWholeChunks(bytes: readonly number[]): boolean {
    let start = Resources.pngSignatureLength;
    let dataEnd = 0;
    let dataLength = 0;
    while (start + Resources.pngChunkFrameLength <= bytes.length) {
      const length = LauncherImage.readNumber(bytes, start);
      const end = start + Resources.pngChunkFrameLength + length;
      if (end > bytes.length || LauncherImage.checksum(bytes.slice(start + 4, end - 4)) !== LauncherImage.readNumber(bytes, end - 4))
        return false;
      const type = LauncherImage.readNumber(bytes, start + 4);
      if (type === Resources.pngEndChunk)
        return dataLength > 0 && length === 0 && end === bytes.length;
      if (type === Resources.pngHeaderChunk && start > Resources.pngSignatureLength)
        return false;
      if (type === Resources.pngDataChunk) {
        if (dataEnd > 0 && dataEnd !== start)
          return false;
        dataEnd = end;
        dataLength += length;
      }
      start = end;
    }
    return false;
  }

  private static readNumber(bytes: readonly number[], start: number): number {
    return bytes.slice(start, start + 4).reduce((value, t) => value * 0x100 + t, 0);
  }

  private static checksum(bytes: readonly number[]): number {
    let value = 0xffffffff;
    for (const byte of bytes) {
      value ^= byte;
      for (let bit = 0; bit < 8; bit++)
        value = value >>> 1 ^ ((value & 1) === 1 ? Resources.pngChecksumPolynomial : 0);
    }
    return (value ^ 0xffffffff) >>> 0;
  }
}
