/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { WebViewNavigationKind } from "../enums/web-view-navigation-kind.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class WebViewNavigation {
  private static readonly FIELDS: readonly string[] = [Resources.kindField, Resources.originField, Resources.isUnreachableField, Resources.isProxiedField, Resources.isAppPortField,
    Resources.loadField, Resources.isOnNetworkField];
  private static readonly KINDS: readonly WebViewNavigationKind[] = Object.values(WebViewNavigationKind);

  public readonly kind: WebViewNavigationKind;
  public readonly origin: string | null;
  public readonly isUnreachable: boolean;
  public readonly isProxied: boolean;
  public readonly load: number | null;
  public readonly isAppPort: boolean;
  public readonly isOnNetwork: boolean;

  public constructor(kind: WebViewNavigationKind, origin: string | null = null, isUnreachable: boolean = false, isProxied: boolean = false, load: number | null = null,
    isAppPort: boolean = false, isOnNetwork: boolean = false) {
    if ((kind === WebViewNavigationKind.Refused) !== !Object.isNull(origin))
      throw new ArgumentException(Resources.webViewNavigationInvalid, Resources.originField);
    if (isUnreachable && kind !== WebViewNavigationKind.Refused)
      throw new ArgumentException(Resources.webViewNavigationUnreachableInvalid, Resources.isUnreachableField);
    if (isProxied && !isUnreachable)
      throw new ArgumentException(Resources.webViewNavigationProxiedInvalid, Resources.isProxiedField);
    if (isAppPort && (isUnreachable || kind !== WebViewNavigationKind.Refused))
      throw new ArgumentException(Resources.webViewNavigationAppPortInvalid, Resources.isAppPortField);
    if (isOnNetwork && (!isUnreachable || isProxied))
      throw new ArgumentException(Resources.webViewNavigationNetworkInvalid, Resources.isOnNetworkField);
    if (!Object.isNull(load) && (kind !== WebViewNavigationKind.Started || !Number.isSafeInteger(load) || load < 1))
      throw new ArgumentException(Resources.webViewNavigationLoadInvalid, Resources.loadField);

    this.kind = kind;
    this.origin = origin;
    this.isUnreachable = isUnreachable;
    this.isProxied = isProxied;
    this.load = load;
    this.isAppPort = isAppPort;
    this.isOnNetwork = isOnNetwork;
  }

  public static fromJson(value: unknown, path?: string): WebViewNavigation {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewNavigation.FIELDS);
    return WireContract.create(reader, () => new WebViewNavigation(
      reader.readOneOf(Resources.kindField, WebViewNavigation.KINDS),
      reader.hasField(Resources.originField) ? reader.readString(Resources.originField) : null,
      reader.hasField(Resources.isUnreachableField) && reader.readBoolean(Resources.isUnreachableField),
      reader.hasField(Resources.isProxiedField) && reader.readBoolean(Resources.isProxiedField),
      reader.hasField(Resources.loadField) ? reader.readInteger(Resources.loadField) : null,
      reader.hasField(Resources.isAppPortField) && reader.readBoolean(Resources.isAppPortField),
      reader.hasField(Resources.isOnNetworkField) && reader.readBoolean(Resources.isOnNetworkField)));
  }

  public toJson(): JsonObject {
    return {
      [Resources.kindField]: this.kind,
      ...Object.isNull(this.origin) ? {} : { [Resources.originField]: this.origin },
      ...this.isUnreachable ? { [Resources.isUnreachableField]: true } : {},
      ...this.isProxied ? { [Resources.isProxiedField]: true } : {},
      ...this.isAppPort ? { [Resources.isAppPortField]: true } : {},
      ...this.isOnNetwork ? { [Resources.isOnNetworkField]: true } : {},
      ...Object.isNull(this.load) ? {} : { [Resources.loadField]: this.load }
    };
  }
}
