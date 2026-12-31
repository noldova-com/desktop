/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { AccentEdgeReach, AccentEdgeSide, DockSide, DocumentContribution, DocumentMarkerPlacement, DocumentMarkerTone, FileNotOpenedException, FileNotShownException, InAppBrowserTakenException, KeepsCtrlKeysDirective, LinkGesture, LinkPlace, MicrophoneState, PlaceholderContribution, RuntimeRequestException, SettingsRow, TimeFormatService, UndoProviderTakenException, ViewContribution, ViewToolbarBandComponent, WindowException, WindowPartTokens } from "@noldova/desktop.window";
import { LinkGesture as KitLinkGesture } from "@noldova/ui.components.angular";

import * as api from "../../src/api/index";
import { ViewToolbarBandComponent as SourceViewToolbarBandComponent } from "../../src/app/components/view-toolbar-band/view-toolbar-band.component";
import { KeepsCtrlKeysDirective as SourceKeepsCtrlKeysDirective } from "../../src/app/directives/keeps-ctrl-keys.directive";
import { AccentEdgeReach as SourceAccentEdgeReach } from "../../src/app/enums/accent-edge-reach";
import { AccentEdgeSide as SourceAccentEdgeSide } from "../../src/app/enums/accent-edge-side";
import { DockSide as SourceDockSide } from "../../src/app/enums/dock-side";
import { DocumentMarkerPlacement as SourceDocumentMarkerPlacement } from "../../src/app/enums/document-marker-placement";
import { DocumentMarkerTone as SourceDocumentMarkerTone } from "../../src/app/enums/document-marker-tone";
import { LinkPlace as SourceLinkPlace } from "../../src/app/enums/link-place";
import { MicrophoneState as SourceMicrophoneState } from "../../src/app/enums/microphone-state";
import { FileNotOpenedException as SourceFileNotOpenedException } from "../../src/app/exceptions/file-not-opened.exception";
import { FileNotShownException as SourceFileNotShownException } from "../../src/app/exceptions/file-not-shown.exception";
import { InAppBrowserTakenException as SourceInAppBrowserTakenException } from "../../src/app/exceptions/in-app-browser-taken.exception";
import { RuntimeRequestException as SourceRuntimeRequestException } from "../../src/app/exceptions/runtime-request.exception";
import { UndoProviderTakenException as SourceUndoProviderTakenException } from "../../src/app/exceptions/undo-provider-taken.exception";
import { WindowException as SourceWindowException } from "../../src/app/exceptions/window.exception";
import { DocumentContribution as SourceDocumentContribution } from "../../src/app/models/document-contribution";
import { MenuDeclarations } from "../../src/app/models/menu-declarations";
import { PlaceholderContribution as SourcePlaceholderContribution } from "../../src/app/models/placeholder-contribution";
import { SettingsRow as SourceSettingsRow } from "../../src/app/models/settings/settings-row";
import { ViewContribution as SourceViewContribution } from "../../src/app/models/view-contribution";
import { WindowPartSource } from "../../src/app/models/window-part-source";
import { WindowPartTokens as SourceWindowPartTokens } from "../../src/app/models/window-part-tokens";
import { TimeFormatService as SourceTimeFormatService } from "../../src/app/services/time-format.service";

describe("the window's API", () => {
  it("publishes the window-part contract", () => {
    expect([AccentEdgeReach, AccentEdgeSide, DockSide, DocumentContribution, DocumentMarkerPlacement, DocumentMarkerTone, FileNotOpenedException, FileNotShownException, InAppBrowserTakenException, KeepsCtrlKeysDirective, LinkGesture, LinkPlace, MicrophoneState, PlaceholderContribution, RuntimeRequestException, SettingsRow, TimeFormatService, UndoProviderTakenException, ViewContribution, ViewToolbarBandComponent, WindowException, WindowPartTokens])
      .toEqual([SourceAccentEdgeReach, SourceAccentEdgeSide, SourceDockSide, SourceDocumentContribution, SourceDocumentMarkerPlacement, SourceDocumentMarkerTone, SourceFileNotOpenedException, SourceFileNotShownException, SourceInAppBrowserTakenException, SourceKeepsCtrlKeysDirective, KitLinkGesture, SourceLinkPlace, SourceMicrophoneState, SourcePlaceholderContribution, SourceRuntimeRequestException, SourceSettingsRow, SourceTimeFormatService, SourceUndoProviderTakenException, SourceViewContribution, SourceViewToolbarBandComponent, SourceWindowException, SourceWindowPartTokens]);
  });

  it("leaves what only the build's generated source uses to the build entry", () => {
    expect(Object.values(api)).not.toContain(MenuDeclarations);
    expect(Object.values(api)).not.toContain(WindowPartSource);
  });
});
