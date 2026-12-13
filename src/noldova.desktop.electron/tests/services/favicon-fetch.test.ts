/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer } from "node:http";
import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Resources } from "../../src/resources.js";
import { FaviconFetch } from "../../src/services/favicon-fetch.js";

@TestClass
export class FaviconFetchTests {
  @TestMethod
  public async connectsOnlyToThePinnedAddressWithTheOriginalHostAndNoRedirectOrCredentials(): Promise<void> {
    const seen: string[] = [];
    const server = createServer((request, response) => {
      seen.push(`${request.headers.host} ${request.url} ${String(request.headers.cookie)} ${String(request.headers.authorization)}`);
      if (request.url === "/redirect")
        response.writeHead(302, { Location: "/other" }).end();
      else if (request.url === "/large")
        response.end(Buffer.alloc(Resources.faviconByteLimit + 1));
      else
        response.end(Buffer.from([1, 2, 3]));
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      if (Object.isNull(address) || Object.isString(address))
        throw new Error("Missing icon server port.");
      const host = `icons.invalid:${address.port}`;
      const signal = new AbortController().signal;
      const read = (path: string): Promise<Uint8Array | null> => new FaviconFetch(`http://${host}/${path}`).readPinnedAsync("127.0.0.1", signal);

      Assert.areEqual("1,2,3", Array.from(await read("icon") ?? []).join());
      Assert.isNull(await read("redirect"));
      Assert.isNull(await read("large"));
      await Assert.throwsAsync(() => new FaviconFetch(`https://${host}/icon`).readPinnedAsync("127.0.0.1", signal), Error);

      Assert.areEqual(["icon", "redirect", "large"].map(t => `${host} /${t} undefined undefined`).join(), seen.join());
    }
    finally {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    }
  }
}
