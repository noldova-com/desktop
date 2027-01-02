/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class Resources {
  public static readonly publicOriginsField: string = "publicOrigins";
  public static readonly networkSitesField: string = "networkSites";
  public static readonly linkPressedKind: string = "LinkPressed";
  public static readonly allowMethod: string = "pages.allow";
  public static readonly openEndpointMethod: string = "pages.openEndpoint";
  public static readonly navigateMethod: string = "pages.navigate";
  public static readonly clearMethod: string = "pages.clear";
  public static readonly clearFilesMethod: string = "pages.clearFiles";
  public static readonly forgetMethod: string = "pages.forget";
  public static readonly mainProfile: string = "main";
  public static readonly hostsField: string = "hosts";
  public static readonly addressesField: string = "addresses";
  public static readonly listMethod: string = "pages.list";
  public static readonly captureMethod: string = "pages.capture";
  public static readonly eventsMethod: string = "pages.events";
  public static readonly refusalsMethod: string = "pages.refusals";
  public static readonly navigationRefusedKind: string = "NavigationRefused";
  public static readonly addressField: string = "address";
  public static readonly fromPressField: string = "fromPress";
  public static readonly windowsMethod: string = "pages.windows";
  public static readonly newWindowRequestedKind: string = "NewWindowRequested";
  public static readonly fromLinkField: string = "fromLink";
  public static readonly pressMethod: string = "pages.press";
  public static readonly typeMethod: string = "pages.type";
  public static readonly clickMethod: string = "pages.click";
  public static readonly moveMethod: string = "pages.move";
  public static readonly wheelMethod: string = "pages.wheel";
  public static readonly focusMethod: string = "pages.focus";
  public static readonly controlMethod: string = "pages.control";
  public static readonly dispatchMouseEventMethod: string = "Input.dispatchMouseEvent";
  public static readonly mouseTypes: readonly string[] = ["mousePressed", "mouseReleased"];
  public static readonly moveType: string = "mouseMoved";
  public static readonly wheelType: string = "mouseWheel";
  public static readonly evaluateMethod: string = "Runtime.evaluate";
  public static readonly runtimeEnableMethod: string = "Runtime.enable";
  public static readonly runtimeDisableMethod: string = "Runtime.disable";
  public static readonly runtimeMethod: string = "pages.runtime";
  public static readonly logEnableMethod: string = "Log.enable";
  public static readonly watchReportsMethod: string = "pages.watchReports";
  public static readonly reportsMethod: string = "pages.reports";
  public static readonly networkEnableMethod: string = "Network.enable";
  public static readonly watchRequestsMethod: string = "pages.watchRequests";
  public static readonly navigationHistoryMethod: string = "Page.getNavigationHistory";
  public static readonly historyMethod: string = "pages.history";
  public static readonly protocolMethod: string = "pages.protocol";
  public static readonly filterMethod: string = "pages.filter";
  public static readonly filteredMethod: string = "pages.filtered";
  public static readonly privacyMethod: string = "pages.privacy";
  public static readonly clearSiteMethod: string = "pages.clearSite";
  public static readonly storingMethod: string = "pages.storing";
  public static readonly usesMethod: string = "pages.uses";
  public static readonly pageUsedKind: string = "PageUsed";
  public static readonly originField: string = "origin";
  public static readonly isPopUpField: string = "isPopUp";
  public static readonly blockedField: string = "blocked";
  public static readonly cutField: string = "cut";
  public static readonly stylesField: string = "styles";
  public static readonly scriptField: string = "script";
  public static readonly isFilteredField: string = "isFiltered";
  public static readonly isEnabledField: string = "isEnabled";
  public static readonly focusNodeMethod: string = "DOM.focus";
  public static readonly dispatchKeyEventMethod: string = "Input.dispatchKeyEvent";
  public static readonly insertTextMethod: string = "Input.insertText";
  public static readonly keyTypes: readonly string[] = ["rawKeyDown", "keyUp"];
  public static readonly captureScreenshotMethod: string = "Page.captureScreenshot";
  public static readonly imageFormat: string = "png";
  public static readonly captureTimeout: number = 5_000;
  public static readonly viewField: string = "view";
  public static readonly urlField: string = "url";
  public static readonly isControlledField: string = "isControlled";
  public static readonly keyField: string = "key";
  public static readonly codeField: string = "code";
  public static readonly textField: string = "text";
  public static readonly xField: string = "x";
  public static readonly yField: string = "y";
  public static readonly deltaField: string = "delta";
  public static readonly idField: string = "id";
  public static readonly resultField: string = "result";
  public static readonly objectIdField: string = "objectId";
  public static readonly leftButton: string = "left";
  public static readonly noButton: string = "none";
  public static readonly noElementMessage: string = "The page has no element with that id.";
  public static readonly nativeKeyCodeField: string = "nativeKeyCode";
  public static readonly modifiersField: string = "modifiers";
  public static readonly buttonField: string = "button";
  public static readonly takenAnswer: string = "Taken";
  public static readonly dataField: string = "data";
  public static readonly permitMethod: string = "pages.permit";
  public static readonly permitField: string = "permit";
  public static readonly runningMethod: string = "pages.running";
  public static readonly runningField: string = "running";
  public static readonly noViewMessage: string = "The pages fixture has no web view at that place in its list.";
}
