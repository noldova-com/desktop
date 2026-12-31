/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { CommandLineResources } from "../command-line.resources.js";
import { Resources } from "../resources.js";
import { LaunchFile } from "./launch-file.js";
import { WebViewLogins } from "./web-view-logins.js";

export class LaunchLink {
  public readonly options: readonly string[];
  public readonly addresses: readonly string[];

  private constructor(options: readonly string[], addresses: readonly string[]) {
    this.options = options;
    this.addresses = addresses;
  }

  public static hasPayload(argv: readonly string[]): boolean {
    const marker = argv.indexOf(CommandLineResources.webLinkArgument);
    if (marker < 0)
      return false;
    const separator = argv.indexOf(CommandLineResources.endOfOptions, marker + 1);
    return separator >= 0 && separator + 1 < argv.length;
  }

  public static read(argv: readonly string[], takesLogins: boolean = false): LaunchLink | null {
    const index = argv.indexOf(CommandLineResources.webLinkArgument);
    if (index < 0)
      return null;

    const options = argv.slice(0, index);
    if (argv[index + 1] !== CommandLineResources.endOfOptions)
      return new LaunchLink(options, []);

    const addresses: string[] = [];
    for (const argument of argv.slice(index + 2)) {
      const address = LaunchLink.accept(argument, takesLogins);
      if (Object.isNull(address))
        return new LaunchLink(options, []);
      addresses.push(address);
    }
    return new LaunchLink(options, addresses);
  }

  public static accept(argument: string, takesLogins: boolean = false): string | null {
    return LaunchLink.validate(argument, takesLogins) ?? LaunchFile.addressOf(argument);
  }

  public static validate(address: string, takesLogins: boolean = false): string | null {
    if (address.length > Resources.webViewAddressLimit || address.trim() !== address || Resources.controlCharacterPattern.test(address))
      return null;
    const url = URL.parse(address);
    if (Object.isNull(url) || url.href.length > Resources.webViewAddressLimit || !Resources.webViewSchemes.includes(url.protocol) || (!takesLogins && WebViewLogins.holdsLogin(url.href)))
      return null;
    const prefix = url.protocol + Resources.webViewOriginSeparator;
    return address.slice(0, prefix.length).toLowerCase() === prefix ? url.href : null;
  }
}
