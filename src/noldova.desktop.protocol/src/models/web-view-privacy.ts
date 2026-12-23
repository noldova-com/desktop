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

import { WebViewReferrer } from "../enums/web-view-referrer.js";
import { WebViewThirdPartyCookies } from "../enums/web-view-third-party-cookies.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class WebViewPrivacy {
  private static readonly FIELDS: readonly string[] = [
    Resources.thirdPartyCookiesField, Resources.referrerField, Resources.hyperlinkAuditingField, Resources.globalPrivacyControlField, Resources.exemptSitesField,
    Resources.scriptField
  ];
  private static readonly COOKIES: readonly WebViewThirdPartyCookies[] = Object.values(WebViewThirdPartyCookies);
  private static readonly REFERRERS: readonly WebViewReferrer[] = Object.values(WebViewReferrer);

  public readonly thirdPartyCookies: WebViewThirdPartyCookies;
  public readonly referrer: WebViewReferrer;
  public readonly hyperlinkAuditing: boolean;
  public readonly globalPrivacyControl: boolean;
  public readonly exemptSites: readonly string[];
  public readonly script: string | null;

  public constructor(thirdPartyCookies: WebViewThirdPartyCookies = WebViewThirdPartyCookies.Allow, referrer: WebViewReferrer = WebViewReferrer.Default, hyperlinkAuditing: boolean = true,
    globalPrivacyControl: boolean = false, exemptSites: readonly string[] = [], script: string | null = null) {
    if (exemptSites.length > Resources.webViewExemptSitesLimit || !exemptSites.every(t => Resources.webViewSitePattern.test(t)))
      throw new ArgumentException(Resources.webViewExemptSitesInvalid, Resources.exemptSitesField);
    if (!Object.isNull(script) && script.length > Resources.webViewInjectionLimit)
      throw new ArgumentException(Resources.webViewPrivacyScriptTooLong, Resources.scriptField);

    this.thirdPartyCookies = thirdPartyCookies;
    this.referrer = referrer;
    this.hyperlinkAuditing = hyperlinkAuditing;
    this.globalPrivacyControl = globalPrivacyControl;
    this.exemptSites = [...exemptSites];
    this.script = script;
  }

  public static fromJson(value: unknown, path?: string): WebViewPrivacy {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewPrivacy.FIELDS);
    return WireContract.create(reader, () => new WebViewPrivacy(
      reader.hasField(Resources.thirdPartyCookiesField) ? reader.readOneOf(Resources.thirdPartyCookiesField, WebViewPrivacy.COOKIES) : WebViewThirdPartyCookies.Allow,
      reader.hasField(Resources.referrerField) ? reader.readOneOf(Resources.referrerField, WebViewPrivacy.REFERRERS) : WebViewReferrer.Default,
      reader.hasField(Resources.hyperlinkAuditingField) ? reader.readBoolean(Resources.hyperlinkAuditingField) : true,
      reader.hasField(Resources.globalPrivacyControlField) ? reader.readBoolean(Resources.globalPrivacyControlField) : false,
      reader.hasField(Resources.exemptSitesField) ? reader.readStringArray(Resources.exemptSitesField) : [],
      reader.hasField(Resources.scriptField) ? reader.readString(Resources.scriptField) : null));
  }

  public toJson(): JsonObject {
    return {
      [Resources.thirdPartyCookiesField]: this.thirdPartyCookies,
      [Resources.referrerField]: this.referrer,
      [Resources.hyperlinkAuditingField]: this.hyperlinkAuditing,
      [Resources.globalPrivacyControlField]: this.globalPrivacyControl,
      [Resources.exemptSitesField]: [...this.exemptSites],
      ...Object.isNull(this.script) ? {} : { [Resources.scriptField]: this.script }
    };
  }
}
