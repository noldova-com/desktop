/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewFrameValues {
  public static read<TFrame, TValue>(readFrames: () => readonly TFrame[], readValue: (frame: TFrame) => TValue): readonly TValue[] {
    return WebViewFrameValues.tryRead(readFrames).flatMap(frames => frames.flatMap(frame => WebViewFrameValues.tryRead(() => readValue(frame))));
  }

  public static readOne<T>(readValue: () => T | null | undefined): T | null {
    return WebViewFrameValues.tryRead(readValue)[0] ?? null;
  }

  private static tryRead<T>(read: () => T): readonly T[] {
    try {
      return [read()];
    }
    catch {
      return [];
    }
  }
}
