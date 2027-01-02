/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Page } from "@playwright/test";

interface IDriverPage {
  readonly delegate: { readonly _mainFrameSession: { readonly _client: { send(method: string, parameters: { readonly enabled: boolean }): Promise<unknown> } } };
}

interface IDrivenPage {
  readonly _connection: { toImpl(page: Page): IDriverPage };
}

export class SystemFocusFixture {
  public static async useAsync(window: Page): Promise<void> {
    for (const page of window.context().pages()) {
      const { _connection: connection } = page as unknown as IDrivenPage;
      await connection.toImpl(page).delegate._mainFrameSession._client.send("Emulation.setFocusEmulationEnabled", { enabled: false });
    }
  }
}
