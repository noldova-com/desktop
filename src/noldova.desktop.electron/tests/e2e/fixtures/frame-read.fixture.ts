/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ElectronApplication } from "@playwright/test";

import type { IFrameQuery } from "./i-frame-query.ts";
import type { IFrameRead } from "./i-frame-read.ts";

export class FrameReadFixture {
  public static readAsync(application: ElectronApplication, query: IFrameQuery): Promise<IFrameRead | null> {
    return application.evaluate(async ({ webContents }, { view, frame, script, allowsFailure }): Promise<IFrameRead | null> => {
      const guests = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      const guest = typeof view === "number" ? guests[view] : guests.find(t => t.getURL() === view);
      const main = guest?.mainFrame;
      const place = frame === null ? main : typeof frame === "number" ? main?.frames[frame] : main?.framesInSubtree.filter(Boolean).find(t => t.url === frame);
      if (guest === undefined || !place)
        return null;
      const { url: address, processId, routingId } = place;
      const gone = Promise.withResolvers<null>();
      const check = (): void => {
        if (guest.isDestroyed() || place.isDestroyed() || place.processId !== processId || place.routingId !== routingId)
          gone.resolve(null);
      };
      guest.on("did-frame-navigate", check);
      guest.on("destroyed", check);
      try {
        const answer = place.executeJavaScript(script).then((value: unknown) => ({ address, value }));
        return await Promise.race([gone.promise, allowsFailure ? answer.catch(() => ({ address, value: null })) : answer]);
      }
      finally {
        guest.off("did-frame-navigate", check);
        guest.off("destroyed", check);
      }
    }, query);
  }
}
