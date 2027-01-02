# Changelog

**Scope:** What each published version of this repository's packages holds, newest first.

Each version's section is written by the pull request that changes the version, from the pull requests merged since the previous version, as the [README](README.md#releases) says; other pull requests don't edit this file.

## 0.0.102

**What to change or check in an app**

- `@noldova/desktop.window` now needs `@noldova/ui.components.angular` 0.0.147 or newer (#2050).
- A person can give a command a shortcut of two presses, such as Ctrl+E, D (#2024).
  A module that keeps keys for itself, such as a terminal, lets the window have the first press too: `findWindowCommand` gives `null` for it, and the new `findWindowCommands(event)` of the window part's context lists the commands it can start.
  The app's shortcuts that a runtime part reads give that first press with no command.
- Code with a `switch` or a `Record` over every value of `WebViewPermission` gets a new one, `Autoplay` (#2023).
- Only a class or a test double that implements one of these interfaces itself has something to add; an app that starts Noldova Desktop as usual, or uses `FakeWindowPartContext`, changes nothing:
  - `IWebViewContents`: `on` for `did-redirect-navigation` and `audio-state-changed` (#2023).
  - `IWindowPartContext`: `findWindowCommands`, which is optional (#2024).
  - `IPopUpWindow`: `showOrigin` gets an optional hint, shown after the origin (#2024).
  - `IWebViewEngine`: its last optional parameter, `startsSound`, says whether a view's page may start its sound by itself (#2023).

**Shortcuts**

- A command can take two presses, such as `Mod+E D`, as its default or as the person's choice in Settings (#2024).
  The first needs Ctrl, Cmd or Alt, and a plain letter can follow.
  The window waits for the second press without a time limit and says so; Escape, a mouse press or another window in front ends the wait.
  A module gives such a default as text, and reads it with `KeyChord.parseDefault`, or `KeyChord.findBinding` for one the person chose.
  Stop agents keeps its single key.
- An earlier version of the app sees only the single keys; the two-press ones are there again after the next update (#2024).

**Web views**

- A module can let a site start its sound without a press, where the person wants that (#2023).
  It names `Autoplay` in the `permissions` of its `webViews.json`, and `setPermissionAsync` keeps the person's choice: `Allow`, `Block`, or `Ask`, which starts the sound on a site where the person has listened before.
  It gives the view's first address to `openAsync` in `startAddress`, since the engine decides at a view's start.
  The first address of an empty view, such as a new tab, works the same way (#2038).
  Without `Autoplay` every site waits for a press, as before.
- A page out of sight, such as one in another tab, can't open the print dialog over the page in front (#2057).
  Such a page has to be printed again once it is in front.
- In the developer tools, the icon of a button stays visible under the pointer and while it is pressed (#2055).

**Settings**

- The title and the controls of a setting or a shortcut stay in place when Reset appears (#2044).
- When a save fails, the field keeps what the person typed, with the error, also when it is a number written in another way, such as 014 (#2033).
  A save that ends while the person types a number, such as 1.05, no longer changes what they typed.
- Some texts of Keyboard shortcuts, Window opacity, Blur and Check spelling say more exactly what the app does, and so does the question before a Mac update that may need an administrator's password (#2046).

**Building an app**

- The download of Electron is tried for about ten minutes instead of one, and a failure names the network error (#2025).
- On Windows, the package smoke says so before it installs when another program has the app's entry in the Start menu, and leaves that entry alone (#2026).
  It also removes the entries of its own that a cut-off smoke left (#2037).

**Documents**

- The READMEs, the documents and the API's descriptions promise only what the code does, such as for lasting terminals, backups and links (#2046).

## 0.0.101

**What to change or check in an app**

- Listing, attaching and forgetting a lasting pseudo-terminal can now reject with the new `TerminalHostUnreachableException`, where they gave an empty list or "not found" before, while a terminal host runs that can't be reached or one of an earlier version may still hold the terminal (#1952, #1992).
  A module that treats an empty list as "nothing runs" handles that error.
- Code with a `switch` or a `Record` over every value of one of these gets new ones: `WebViewEventKind` with `AppLinkRequested` and `AppLinkSettled` (#1927), `StartupStateKind` with `KeyFolderNotPrivate` and `KeyFolderOfAnotherAccount` (#1984), and `CloseRequestKind` with `Keep` (#1987).
- The provider of `provideMenuGroup` can now also give a `MenuNoteContribution` (#1898).
  Code that calls a provider and reads its rows, such as a test double of the window part's context, first keeps the entries that are a `MenuRowContribution`.
- Only a class or a test double that implements one of these interfaces itself has to add the new members; an app that starts Noldova Desktop as usual, or uses `FakeRuntimePartContext` and `FakeWindowPartContext`, changes nothing:
  - `IRuntimePartContext`: `readLastingPseudoTerminalHostAsync` (#1952), `readLastingPseudoTerminalsAsync` (#1992) and `microphone` (#1941).
  - `IWindowPartContext`: `prepareDocument` (#1980) and `microphone` (#1941).
  - `IPowerMonitorHost`: `on` for `lock-screen` and `suspend` (#1941).
  - `IQuitHost`: `askLastTextsAsync` (#1987).
  - `IQuitWatchHost`: `numberQuestion` (#1987).
- On macOS and Linux an app starts only when the folder with its runtime's key, `discovery` in the data folder, is private to the person's account (#1984).
  A folder that isn't is made private by itself; when that fails, the start says why and shows the folder.
  An app that lets the person choose the data folder can meet this on a disk that keeps no owner or mode.
- On macOS and Linux both ends of the runtime's connection check that the other runs as the same account (#1947).
  A tool of the app's own that connects as another user is refused; the new `PeerAccountException` and `EndpointRefusedException` say so.
- A program that talks to the runtime without these packages reads the update's number from `desktop.updating`, an `UpdateAnnouncement`, and gives it back in the optional `UpdateSaved.update` (#2004).
  An answer that names an earlier update is refused; one without a number counts as before.

**Windows and tabs**

- The keyboard follows a switch to another tab (#2010).
- A window part can have a document's page made behind the tab in front with `prepareDocument(name, instance)`, such as a web page the person opens in a tab behind, so it is loaded when they go there (#1980).
  Restored tabs, and documents nobody asks for, still wait for their first show.
- A tab that is closed and opened again at once gets a new page (#1980).
- The card that names a new tab group opens once the tab row stands still, and stays open while the person types (#1972).
  The row keeps the current tab whole when a group's name takes more or less room.
- With Auto-hide, the button that shows or hides a dock does what it said when the press began, however long the press is held (#1970).
- A module's menu group can hold a short text that is no row, such as "No commands yet", with the new `MenuNoteContribution` (#1898).

**Web views**

- A module can let the person's own press on a mail link, a phone link or a link of another app open that app (#1927).
  It is off until the module's `webViews.json` says `"appLinks": true`.
  Mail and phone links open at once, and every other link asks first, naming the site and the app: the event `AppLinkRequested` brings the question, `answerAppLinkAsync` on the view's handle answers it, and `AppLinkSettled` takes it away.
  When no app opens the link, `RequestRefused` has `appMissing`.
- In an app without agents, the person can open a site whose certificate isn't trusted, such as a router's or a printer's page (#1978).
  `LoadFailed` says what is wrong in `certificate`, a `WebViewCertificateProblem`, and has an `id` when the person may go on; `openUntrustedAsync(id)` on the view's handle opens the page.
  The choice holds for that site and that certificate until the app ends, and `State` has `isUntrusted` for its pages, so the module can show that they aren't secure.
  A module that does nothing with it refuses such a site as before.
- Developer tools that open or change their size under a dialog show a right picture, and a picture that fails is tried again (#1948, #1991).

**Settings**

- A setting shows the newest value the person chose while earlier saves still go on, so quick presses on a slider count from there (#1958).
- A number or a text that can't be used keeps its message after it is typed again, and Enter tries a failed save again (#1995).
- Changes that two windows make at the same time to shortcuts, lists, muted modules or spelling languages are both kept (#2008).
  A shortcut that can't be read no longer hides the others, and it stays on the disk.
  A client sends what it started from in the new optional `base` of a setting's change; without it the value replaces the setting, as before.
- On macOS, Settings says when the system blocks the app's notifications, with a button to the system's own page (#1901).
  The app says so once it was allowed on that Mac or has sent a notification from this version on.

**Terminals**

- New terminals open while the terminal host of an earlier version is left over after a crash and an update, and the old one keeps its terminals (#1992).
  The list behind the bell says so, and a message says why when no terminal can be opened.
  After a restart of the computer, another program with that host's process number isn't taken for it (#2003).
- On Windows, an update asks the person to restart the computer first when such a host would be ended by the installer (#1992).
- A lasting terminal that is being ended stays in the list, with `isEnding`, until its end is known (#1952).
- `readLastingPseudoTerminalsAsync` gives the kept terminals together with their host's id, and attaching and forgetting take that id, so a module can't reach another host's terminal by mistake; `PseudoTerminalHostChangedException` says that the host changed (#1992).
  `readLastingPseudoTerminalHostAsync` also counts the runtime's runs (#1952).

**Starting, updating and quitting**

- Text typed in a window while the app quits is saved or kept on the device, or the person is asked before it is lost (#1987).
  Right before the app ends, each window takes no more input and keeps its unsaved text once more.
  When a text can't be kept, a dialog says so, names the window when several are open and offers Cancel first, and "Quit now" loses only the texts its question was about.
- The app quits cleanly while a web view's page still waits to load (#2018).
- An update stops, and says so, when a window's open tabs can't be saved (#1996).
- An answer to an earlier update never counts for the next one (#2004).
- A file of the app on this device that can't be read for a moment is never written over, such as unsaved texts, the list of windows or an update that is ready (#1979).
- One backup whose record can't be read no longer keeps the others from being made, compared and restored (#1983).

**The app's own microphone**

- An app can name the module that gets the sound of its own microphone in `desktop.product.microphoneModule` (#1941).
  The module's parts use `microphone` of their contexts, and [MODULES.md](documents/MODULES.md#the-apps-own-microphone) says how.
  It can't be turned on yet: the question that asks the person comes in a later version, and the microphone stays off until then.

## 0.0.100

This is the first version whose last number has three digits; compare versions as numbers, part by part, since `0.0.100` sorts before `0.0.99` as text.

**What to change or check in an app**

- The window package needs `@noldova/ui.components.angular` 0.0.146 or later, which uses `@angular/cdk` 22.3.6 (#1932).
- An app that names no `permissionsModule` now opens web addresses by the engine's own rules, as other browsers do; [An app without agents](documents/WEB-VIEWS.md#an-app-without-agents) says what that covers (#1902).
  An app that names one keeps its rules, and so does a view opened for its own list of sites alone.
- `openDeveloperToolsAsync()` opens a page's developer tools where the person had them last, and beside the page the first time, where it always opened a window (#1874).
  Pass `WebViewToolsDock.Window` for a window.
- A document's tabs can move to another window only once their module listens with `onDocumentLeaving`; until then they stay where they are (#1796).
- After a change to `Ask` or `Block`, a page that used the camera or the microphone loads again by itself, and it can't hold that back with `beforeunload` (#1904).
  An app that loads the page itself afterwards can leave that out, and the event `DevicesEnded` tells it when the device has ended.
- On macOS, a test that lists every page of the app, such as with Playwright's `windows()`, finds one more once a window's first web view has opened: the plain dark page that covers a page's way into and out of full screen (#1877).
  It isn't a window of its own.
- On macOS and Linux an app's data folder is private to the person at every start, with mode `0700` (#1869).
  A tool of the app's own that runs as another user has to get what it needs from there in another way.
- Code with a `switch` or a `Record` over every value of one of these gets new ones: `StartupStateKind` with `Closing` and `LeftoverRuntime` (#1899), `WebViewEventKind` with `DevicesEnded` (#1904), and `WebViewSleepAnswer` with `SavedPage`, which only a move between windows gives (#1796).
- Only a class or a test double that implements one of these interfaces itself has to add the new members; an app that starts Noldova Desktop as usual, or uses `FakeWindowPartContext`, changes nothing:
  - `IWindowPartContext`: `onDocumentLeaving` (#1796).
  - `IMainProcessWindow`: `destroy` (#1796).
  - `IElectron`: `createCover`, which gives an `IWindowCover` (#1877).
  - `IRuntimeLauncher`: `endLeftoverAsync` (#1899).
  - `IDeveloperToolsWindow`, `IDeveloperToolsOptions` and `IWindowLayer`: the members for docked tools (#1874); `IDeveloperToolsWindow` also has `showPartAsync` (#1920).
- A host with its own `IWebViewSession` passes the asking frame's `origin` to the listener of `onKeyAccounts`; accounts without it are refused (#1863).
  One with its own `IMainProcessEnvironment` says with the optional `hasAgents` whether the app has agents; without it, the rules for an app with agents hold (#1902).

**Windows and tabs**

- In an app with many windows, the person can move a tab or a whole group of tabs to another window, by dragging it there, by dropping it outside every window, or with Move to window in the tab's menu (#1796).
  The title, the group and a web page's history, scroll position and form text come along; the page itself loads again.
  Before something would be lost, such as a call or a file being sent, the window asks once and names it, with a row for each tab when there are several (#1905).
- For a module, `onDocumentLeaving(document, listener)` of the window part's context saves what the other window needs before the tab moves (#1796).
  The command `desktop.moveTabToWindow` has no default key.
- In an app with browser-style tabs, a panel at a side stands right beside the page, with no line and no gap; with forced colors it keeps its line (#1881).
  The panel's edge shows a blue bar while the pointer is on it, while it is dragged and while it has the keyboard (#1916).
- A dock can hide by itself: with Auto-hide, in the menu of its panel, it stays closed to its strip and opens over the documents, so nothing else changes its size or place (#1920).
  It opens on a press on a view in the strip, on the dock's button or on its shortcut, and closes on a press outside it or on Escape.
  It is off until the person turns it on for a dock, in every app without a change of its own; the command is `desktop.autoHideDock`.
  With the tabs in a panel, the pointer resting on their strip opens it too.
- Showing a dock whose tabs are all closed brings back the panel that was closed there last (#1928).
  A panel with instances, such as a terminal, isn't brought back.
- A tab scrolled into view stops before the row's buttons, not under them (#1889).
- While a tab is renamed, it grows with its name (#1916).
- On a touch laptop with Windows, the restore button of a maximized window works again (#1897).

**Web views**

- A page's developer tools open beside the page, at the bottom, the left or the right, or in a window of their own (#1874).
  The place and the size are kept.
  `openDeveloperToolsAsync` takes a `WebViewToolsDock`, the handle has `developerToolsDock`, and the `DeveloperTools` event also has `dock` and `share`.
- Menus, dialogs, popovers and tooltips show in front of docked tools, and a press on a tooltip over a web page or the tools goes on to what lies under it (#1874).
- In an app without agents, web pages open as in other browsers, a router's page or a company's site inside a VPN included (#1902).
  The app keeps the ports of its own endpoints to itself: `NavigationRefused` and the `Refused` answer then have the new optional `isAppPort`, so a module can say so.
- In an app without agents, an address with a user name and a password opens and signs in (#1926).
  A module, the history and the log get the address without them.
- Taking a camera or a microphone back from a site takes effect at once in its open pages, which load again (#1904).
  `setPermissionAsync` and `clearPermissionsAsync` answer once that is done, and the window part gets the new event `DevicesEnded`.
- A security key that holds several accounts for a site offers the choice also when its accounts come before the page's request (#1863).
- A page's way into and out of full screen on macOS is one calm move, without the page at its old size or what is behind the window showing (#1877).
- The cache of web views checks a redirect as it checks any other answer before it keeps it (#1925).

**Starting and quitting**

- When an earlier run of the app still holds the data folder and doesn't answer, the start says so and, where the process can be confirmed, offers to end it and open; Cancel leaves it running (#1899).
  On macOS and Linux the start ends it by itself when the app's own record of it matches.
  An app with its own start screen reads the new `LaunchLimitReachedException.leftover` and calls `RuntimeLauncher.endLeftoverAsync`.
- After 15 seconds the start says that the app is still closing and opens as soon as that is done (#1899).
- Quitting ends a runtime that hangs only when it is the one this app was connected to (#1873).
- An app can explain a long update of its data in its own words with `desktop.product.updateExplanation` in its root `package.json`, one line of up to 160 characters (#1854).
  The startup card shows it after three seconds in place of "This can take several minutes."

**Terminals**

- On macOS, a program that ends right after its start keeps its whole output, in ordinary and in lasting terminals (#1923).
  The runtime package brings a small program for it, `terminal-start`, for both processors; the app's macOS release signs it with the rest, and the package check looks for it.
- After an app is moved to another folder, it opens new terminals while the old copy keeps its own, and says once per start how to reach those (#1856).
- Quitting on Windows right after opening a terminal no longer leaves the terminal host holding the data folder (#1857).

**Notifications**

- On macOS a notification shows the app's icon once (#1880).

**Building and packaging**

- The macOS smoke check of an unsigned package no longer asks for the login keychain; a signed one still uses it (#1930).
  In GitHub Actions and in `release-install` that check needs the package's report.
- On Windows the smoke check follows an app that runs as administrator to its own data folder (#1930).

## 0.0.99

**Settings**

- An app chooses which of Noldova Desktop's own settings it offers, in its root `package.json`'s `desktop.shownSettings`, such as `["desktop.codeSize", "desktop.trayIcon"]` (#1841).
  Every app offers the base, such as Mode, Theme and Keyboard shortcuts; [WINDOW.md](documents/WINDOW.md#the-settings-an-app-shows) lists it and the names an app can choose.
  An app without the list offers them all, as before, and an empty list leaves only the base.
  A setting an app offers still shows only under its usual conditions, such as its platform.
  An optional setting left out of the list follows its default, the app's where `desktop.settingDefaults` gives one, also when the person once chose another value.
- An app can fix the value of a module's setting in `desktop.fixedSettings`, such as `{ "notes.restoreAtStart": true }` (#1841).
  The setting isn't shown, and the module reads the app's value in every scope and on every device.
  A module's valid write or reset of it succeeds and changes nothing.
- In both cases what the person chose stays stored, and applies again once the app offers the setting again or stops fixing it (#1841).
- A module's setting can name the platforms it shows on, with `platforms` in `settings.json`, such as `["windows", "linux"]` (#1841).
  On another platform it is hidden and keeps its value.
  Menus uses it, so it no longer shows on macOS, where it does nothing.
- A setting's `shownWhile` also takes a switch of the same module, with `true` or `false`, such as `{ "setting": "notes.check", "value": true }` (#1841).
  Spelling languages uses it, and shows only while Check spelling is on.
- `SettingMatch.value` in `@noldova/desktop.protocol` is now `string | boolean`: it can be `true` or `false` where it was always text (#1841).
  TypeScript callers that need a string must first check the value's type.
- A module that uses `platforms`, or `shownWhile` with a switch, needs Noldova Desktop 0.0.99 or later, since an older version's build refuses its `settings.json` (#1841).

**Tabs**

- A page can say when it is ready: a module gives `DocumentContribution` the new option `whenReady`, which returns a promise that settles once the document's first data is there (#1844).
  The window calls it when it first shows each tab, also one restored from the last session, with the document's instance, or `undefined` for a document without one; it asks again when the module has restarted.
  The new tab and its title show at once, and the previous page stays in view for at most one second in total, while the component loads and the data arrives.
  With no previous page, the new one shows as soon as its component is loaded.
  With the data already there, return nothing instead of a promise; the page then waits only for its component.
  A throw or a rejection ends the wait for the data alone, and the window reports it with the module's name.
  A document without the option behaves as before.

**Web views**

- When the window passes a shortcut it doesn't use back to a web page, the ordinary keys typed after it no longer reach the page first (#1837).
  They wait up to one second for the engine to report that shortcut, and then go out in the order pressed.
  A dead key, the key after one and the keys used to compose text can still arrive first.
  `IWebViewInput` has two new optional members for it, `isComposing` and `modifiers`.
- A quick drag of an edge beside a web page, such as a dock's, moves it also when the pointer is over the page at once; the drag did nothing (#1833).

**Terminals**

- Fixed a case where a program that ended before the terminal's first read lost its output on macOS (#1839).

## 0.0.98

**Tabs**

- In an app with browser-style tabs, the person can put tabs that belong together into a group with a name and one of six colors, in the row on top and in the Tabs panel (#1787).
  A group is made from a tab's menu, or by dropping a tab on the middle of another.
  A click on its name folds it, a right click or F2 on the name opens its card, and the whole group moves by its name.
  The groups come back after a restart.
- A module can keep a group the person closes and open it again: `onTabGroupClosing` tells it of the group, `openTabGroup` puts its open documents into one again, and `IKeptTabGroup` is what both carry (#1787).
  The menu place `desktop.tabSet`, a group's card, takes a module's rows.
  `FakeWindowPartContext` has both members, and `raiseTabGroupClosing`.
  Only a class that implements `IWindowPartContext` itself has to add the two.
- A tab opened for the first time shows its own page at once when a tab of the same kind was open before (#1820).
  It showed the page of the tab that was left for a moment.

**Settings**

- A module's setting can show only in the apps that ask for it, so a module that several apps use can bring a new feature that is off and hidden in the others (#1826).
  The setting's `shownWith` takes the new condition `"SettingDefault"`, `SettingCondition.SettingDefault` in `@noldova/desktop.protocol`; an app shows the setting by naming it in its root `package.json`'s `desktop.settingDefaults`.
  Everywhere else the setting is hidden and the module reads its own default; a value the person set stays in force.
  Only a whole setting can have the condition, not one option of a choice.
  A module that uses it needs Noldova Desktop 0.0.98 or later.
- While the setting that switches a module's views on and off is hidden, the Modules page and the card in place of such a view offer no switch for it (#1826).

**The window**

- On macOS, Window opacity and Blur change every open window at once, also from blurred to clear (#1821).
  A window no longer has to be closed and opened again.

**Pasting**

- When a paste a module asks for is refused because its field is locked, the keyboard stays where the person was; the locked field took it (#1793).

**Reliability**

- Closing a pop-up window by its shortcut just as it gets the focus no longer crashes the app on Linux (#1832).
  The crash was seen in tests; whether a key pressed by hand could cause it isn't known.
- An app goes on when the terminal or script that started it has ended (#1801).
  Its next line of output failed again and again, until the app ran out of memory.
  `OutputGuard.protect`, new in `@noldova/desktop.runtime`, does this for the output of any Node.js process.
- On Linux and macOS, the process that holds an app's terminals ends its shells, and then itself, when the system asks it to end (#1806).
  It stayed behind with shells that nothing could reach any more.

**The UI kit**

- The packages need the UI kit, `@noldova/ui.components.angular`, in the range `>=0.0.142 <0.1.0` (#1819).

**Building an app**

- `tar`, which this repository uses to build and package its own sample app, moves to 8.1.12, which fixes a high advisory; an app doesn't hold it (#1816).

## 0.0.97

**Tabs**

- In an app with browser-style tabs, the person can keep the tabs in a panel at the side instead of in the top row: Settings, Appearance, Layout, Tabs, "On top", the default, or "In a panel" (#1757).
  The panel lists the tabs below each other, with the tab row's commands below them, and moves between docks like any other.
  Closing it puts the tabs back on top, where they also show whenever the panel can't show them.
  A document whose own first row should take the place of the window's row meanwhile sets the new option `drawsWindowRow`.
- Close all, Close other tabs and Close tabs to the right wait for a question that is already open, such as "Save changes?", and stop there when the person refuses; they skipped that tab and closed the ones after it (#1540).
  The keyboard stays where the person put it while the question was open.
- A module can split a tab of its own, or of a module it depends on, to the right or down: `runCommandAsync` takes `desktop.splitTabRight` and `desktop.splitTabDown` with `{ "tab": "<key>" }` (#1761).

**Web views**

- Back and Forward pressed just as a page is about to appear, such as in a tab that comes back from Recently closed, are no longer lost (#1686).
  Two such presses in the same direction make one move.
- Stop also ends Back, Forward and Reload to a saved page (#1686).
- On macOS, a page that two fingers magnified goes back to its normal size also when its module sets the zoom to 1 or to the view's `usual` zoom, so a module's own key or menu row for it works too (#1775).
- F12, or the system's other key for it, pressed in a page's developer tools closes their window only once the key is done (#1780).
  The app crashed once at that press; it couldn't be made to crash again, so whether this was the cause isn't known.

**Pasting**

- A module can paste into its own focused field or web view from its own button, menu row or shortcut, with `desktop.paste` (#1763).
  Each press of the person's allows one paste, within 5 seconds, and the call never returns what was copied.
  `MODULES.md` has the rules.

**Notifications**

- Pressing a notification brings forward the window that posted it, also a minimized one, rather than the one used last (#1762).
- When a notification changes while the person holds one of its buttons, letting go no longer runs the new command (#1541).
- When the same notification is posted again, the earlier handle no longer updates or dismisses the new one: a runtime part's `update` on it answers `false` (#1541).
  Use the handle of the latest post.

**The window**

- A window whose style sheet, font or title-bar icon wasn't served asks for it once more by itself, without loading the page again, so nothing typed is lost (#1771).
  The log names the file.
- On macOS, the window's buttons stand in the middle of the title bar at every text size (#1757).
- A small window always keeps a part of its title bar free to drag it by, 6rem in the middle, down to the least width and at every interface size (#1781).
  The search field gives way: it leaves out its key, then its placeholder, down to its magnifier alone.
  A title bar with document tabs is as before.

**The UI kit**

- The packages need the UI kit, `@noldova/ui.components.angular`, in the range `>=0.0.141 <0.1.0` (#1791).

**Building an app**

- `noldova-desktop-build install` runs the Angular project's `npm ci` again when the connection to the registry drops, up to three times (#1770).

## 0.0.96

**Web views**

- On macOS, two fingers that move apart on the trackpad magnify the page in a view, up to 4 times, and two that move together bring it back (#1652).
  The place under the fingers stays where it is, and Cmd with 0 goes back to the normal size.
  It is separate from the zoom: it raises no `Zoom` event and nothing is kept for the site.
  A page that handles the gesture itself, such as a map, keeps it, and `"magnify": false` in a module's `webViews.json` leaves it off.
  Windows and Linux stay as they are.
- On macOS, a page's full screen, such as a video's, uses the system's own full screen: only the window's display changes, and every other display keeps its menu bar and its Dock (#1731).
  Entering and leaving now take the system's animation, about half a second each.
- On macOS, a page and its window get the pointer's moves again in a page's full screen and after it; they could stop (#1730).
- On Windows, the button on a playing video no longer goes away at once as the page enters or leaves full screen while the pointer rests; it stays its usual 3 seconds (#1742).
- Ctrl+W, or Cmd+W on the Mac, in a pop-up closes only that pop-up; it closed the tab behind it, and the pop-up with it (#1736).
- A module can tell which call started the page a view shows (#1692).
  A `Started` answer of a load, a reload, Back or Forward has the new `load`, a number, and the `State` event names the same number once that page shows, or `null` when the page itself or anything else than a call started it.
  "Which load a page belongs to" in `WEB-VIEWS.md` has the rules.
- A window part can place an element of its own at the page's edge: the new `handle.anchorName` is the CSS anchor name of the page's own box, which follows as Desktop shows or hides a line above the page (#1722).
- What a part draws over a page, a page's dialogs, the arrow of a swipe and the notice of a held site lie exactly over the page also while such a line shows; they sat too high by its height (#1726).

**The window**

- A window that stays blank because its page loaded without its app, as when one of its files wasn't served, loads the page again by itself, once (#1728).
  The log says why, and names the file when it is one of the app's own.
- A window part can show a notification only for the moment, such as "Archived" with an Undo button: `context.showMomentaryNotification(post)`, which returns a function that closes it (#1734).
  It shows in its own window, closes after 8 seconds unless the pointer or the keyboard is on it, and never reaches the list of notifications, the unread count or the operating system.
- In a see-through window:
  - on Windows, the minimize, maximize and close buttons stand on the title bar itself, no longer on a nearly solid box (#1748);
  - on macOS, a window that comes back from the Dock has a solid ground until it stands in its place, so what is behind no longer shows sharply through for a moment (#1735);
  - the tabs of a full row end at the buttons at its end, rather than run on beneath them (#1727);
  - the narrow bar of a closed side panel looks like the ground around it (#1715).
- The Mode setting offers System, the default, first, then Light and Dark (#1713).
- The window's own icons, in the status bar, the update item and the search field, take the UI kit's softer icon color (#1703).

**The UI kit**

- The packages need the UI kit, `@noldova/ui.components.angular`, in the range `>=0.0.140 <0.1.0` (#1743).

**For code that implements Desktop's own types**

- New members to add: `anchorName` in `IWebViewHandle`, `showMomentaryNotification` in `IWindowPartContext`, `isFocused` in `IPopUpWindow` and `allowMagnify` in `IWebViewContents`.
- `IPopUpWindow` has the new event `focus`, `IWindowContents` has `did-stop-loading`, and `IMainProcessWindow` has `minimize` and `restore`.
- `setSimpleFullScreen` and the events `resized` and `moved` of `IMainProcessWindow` are deprecated: use `setFullScreen`, `resize` and `move`.

## 0.0.95

**Web views**

- A field the person goes to just as a page gets the focus, such as a browser's address field, no longer loses it to the page (#1697).
- Reload on the page of a sent form asks "Send the form again?" also right after the form's load failed, and while another page's load is still under way, which it then stops (#1698).
  It did nothing there, though it answered `Started`.
  An agent's Reload while it controls the view still asks nobody and lets that load go on; it now answers `NoHistory` there.
- A saved web page shows its file name as the title while it loads, when it has no title of its own and when the file can't open (#1700).
  The history and the title of Developer Tools follow the same rule.

**The window**

- On macOS, only an app that offers Window opacity still creates its windows so that they can turn see-through while open; every other app gets ordinary windows again, as before 0.0.94 (#1696).
  An app without the setting also passes over an opacity and a Blur the device still keeps for it.

**Starting an app**

- On Windows and Linux, a saved web page that starts the app from a terminal opens; the file was lost when the app started itself again (#1701).
- On Windows, an app started from a console shows its window; it could load the page and stay hidden (#1706).

## 0.0.94

**The window**

- Where an app offers Window opacity, macOS and Windows 11 now have a switch beside it, Blur, `desktop.windowBlur`: on, as at first, the system blurs what is behind the window; off, it shows clear (#1680).
  The switch shows only below 100 and applies to every open window at once.
  On macOS a window that opened at 100 stays blurred until it's closed and opened again, and a line under the switch says so.
  In a Wayland session on Linux there is no blur, and so no switch: what is behind always shows clear.
- Window opacity itself no longer shows where the system can't draw a see-through window (#1680).
- `WindowAppearance` has the new `isBlurred`, true when left out, and `ShellSettings` the new `windowBlur` (#1680).
  `IMainProcessWindow` has the new method `setHasShadow`, so code that implements the type itself has to add it.

**Releases**

- `release-app.yml` takes the new optional input `package-check`: a command of the app that uses each finished package as a person does, before anything is published (#1681).
  It runs on Linux x64, Windows x64 and both macOS targets, without a secret, and a target that fails stops the release.
  Without the input nothing changes; [BUILD.md](documents/BUILD.md#publication) has what the command reads and its limits.

**The UI kit**

- The packages need the UI kit, `@noldova/ui.components.angular`, in the range `>=0.0.138 <0.1.0` (#1690).

## 0.0.93

**Web views**

- In an app that is a web browser, the person can open a saved web page, an `.html`, `.htm` or `.xhtml` file, from the file manager (#1635).
  It shows in one tab, which can get it back after a restart, and shows pictures and styles, from the web and from its own `<name>_files` folder; its scripts and fonts stay blocked, and it reads no other local file.
  For such a file, `openBrowserLink` gets the file's name as its address and a new third argument, `instance`: the app's browser module opens a tab with it, in the profile that the new `savedPageProfile` in its `webViews.json` names.
  Without `savedPageProfile` the module still gets the file, but its view refuses to open it.
  The new `handle.chooseBrowserFileAsync()` lets the person choose a file again, such as for a copied or reopened tab.
  "Saved web pages" in `WEB-VIEWS.md` has the rules.
- A window that a site opens, such as one for signing in, shows its page again (#1670).
  In the released app it stayed empty.
- A new view opens its page, or the kept session it comes back with, also when an address asked for beside it is refused late (#1662).
  It could stay empty.
- Back or Forward to a saved web page works also while a site is just taking its place in the tab, such as right after the tab was opened again; it could leave the tab on the site (#1679).
  A second press, Stop, a newer address or a link the person follows meanwhile no longer shows a refused page (#1685).
- When the person steps on with a key or the wheel at 25% or 500%, `Zoom` comes again with the same `factor`, so a module can show that the end is reached (#1658).
- On macOS, a two-finger swipe goes back or forward as soon as the fingers lift, not about a second later, when the scroll that follows has ended (#1651).
  Two quick swipes go two pages, and a swipe over a frame of another site works too.
- On macOS, Cmd and a mouse wheel that turns smoothly zoom one step for each notch, at once, also for a slow one (#1638).
  A hard turn, a wheel that spins freely and two fingers on a trackpad go on zooming by their distance.
  A page that is busy or draws slowly zooms no further than a light one (#1657).
- A part of a page that comes from another site no longer stays empty for good when the engine doesn't answer one of the calls that set its rules: it loads after at most 2 seconds for each such call, and the log names the call (#1656).
- Stop, a newer address or a link the person follows now also ends a Back, Forward or Reload whose name is still looked up (#1650).
  What was ended so answers `Started` and reports no refusal, also when its lookup fails afterwards.
- `isProxied` comes only when this very request was refused because its name goes through a proxy, and stays away when the way can't be told (#1650).
- The history of a closed view is taken only once the view that asked for it really opens, so one whose window closes before that leaves it for the next (#1650).

**The window**

- On macOS, a see-through window shows more of what is behind it, also while another window is in front (#1672).
  Large shapes show through the blur, but text doesn't.

**Building an app**

- An app that names a `browserModule` now also offers to open `.html`, `.htm` and `.xhtml` files, without changing the person's default app (#1635).
  It does so in any case, so its browser module needs `savedPageProfile`, or a file the person opens with the app doesn't show.
- `desktop.electron` brings a small native part for macOS, for Apple silicon and Intel, that hears when fingers leave the trackpad (#1651).
  It takes only the app's own scroll events, and where it can't load, a swipe waits for its scroll to end, as before.
  `package-smoke` fails on macOS when the installed app can't hear the fingers.
- `IWebViewEngine` has the new optional method `watchScrollPhases`, and `ScrollPhase` is exported for it; an engine without it works as before (#1651).
  `IWebViewSession` has the new optional method `serveSavedPages`; a session without it shows no saved pages (#1635).
- `setVibrancy` of `IMainProcessWindow` now also takes `"hud"`, so code that implements the type itself has to accept it (#1672).
- The new command `noldova-desktop-build bundle` bundles the `@noldova/` packages installed in an app's `node_modules`, as packaging does, so an app's tests can start the development app on bundled code (#1665).
  It runs after `build`, once for an install, and fails when it leaves a package unbundled that the new `desktop.unbundledPackages` in the app's root `package.json` doesn't name.

## 0.0.92

**Web views**

- A module can bring a closed page back with its Back and Forward entries, its scroll position and, where the closed view kept it, the text of its form fields, as a browser opens a closed tab again (#1226).
  A view opened with the new `keepsClosedHistory` leaves its history behind when the module closes it or its pane, but not when its whole window closes.
  One opened later in the same profile, with the closed view's id as `historyOf`, takes that history; it can be taken once, also when that view then doesn't open.
  The history is kept in memory only, for the module's last 25 closed views and at most 8 MiB of them, and goes when the profile is cleared, the runtime stops or the app ends.
- In an app that is a web browser, a device on the person's network opens by its name, such as `nas` or `printer.local`, when the person opens it themselves (#1628).
  A page, a link from another app or an agent opens no such name; "A name of the local network" in `WEB-VIEWS.md` has the rules.
  When such a name doesn't open, the refusal can carry the new `isProxied`: a hint that a proxy may be the reason, not a sure sign.
- In an app that is a web browser, a page can lead its own tab or pop-up to an address on this computer or its network, such as `http://127.0.0.1:1455`, as many command-line tools need for their sign-in (#1639).
  Everything else a page from the internet asks of such an address stays refused, and so do names of the local network and the ports of the app's own endpoints.
  `handle.navigateAsync` takes the new `pageOrigin` and `form`: a module sets `pageOrigin` for every address a page chose and the module opens in another view, such as a new tab.
  When `NewWindowRequested` carries the new `form`, the module hands that back too, and the form is sent with what was filled in; it comes only for a form to such an address, without files and of at most 1 MB.
  Without `pageOrigin`, a new tab a page asks for still can't open such an address.
  "A local address the person opens" in `WEB-VIEWS.md` has the rules.
- Stop also ends a newly asked address whose name is still looked up, but not yet a Back, Forward or Reload that waits for one, and gives the page its boxes and its focus back (#1628).
- When a page in a pop-up window asks for the person's security key and the key holds several accounts, the pop-up itself asks which one to use (#1623).
  The module no longer gets a list of accounts for a pop-up's request.
- A web view no longer stays empty when its window misses that its page is ready (#1620).
- A module hears that a new web view loads its first address also when the view's empty page still loads, so a new tab shows its Stop button at once (#1630).

**Window**

- A click on the window's title row or in a web page closes an open menu, popover or list of the UI kit (#1629, #1634).
  This holds for one a module's window part opens too, and needs no change in the module; what a module draws itself, such as its own list below a toolbar, it still closes itself.

**Runtime**

- While the daily backup of a module's database is written, the app's own reads and saves no longer wait as long at worst on a slow drive: the copy goes to the drive about every 32 MB (#1484).

**Building an app**

- The packages need the UI kit, `@noldova/ui.components.angular`, in the range `>=0.0.137 <0.1.0`.

## 0.0.91

**Quitting**

- A module can keep a draft's text on the device when the app has to quit before it's saved (#1583).
  `registerUnsavedText()` takes a function that reads the draft as a `KeptText`; `readKeptTextsAsync()` gives a module its kept texts back at the next start, and `forgetKeptTextAsync()` drops one that is saved.
  The dialog names a text that is kept, and "Quit now" is then its default.
  An app's own test doubles must add `readKeptTextsAsync` and `forgetKeptTextAsync` to `IWindowPartContext`.
  `QuitNotice.ofWait` and `QuitNotice.ofFailures` also take the kept texts, and `ofFailures` whether other text is lost.
- Closing the last window while it asks about running work cancels the quit and keeps the window (#1583).

**Web views**

- A module can show the person that a page waits for a security key and let them cancel, with `securityKeys` in `webViews.json` (#1607).
  On macOS and Linux a page now hears that the computer has no passkeys, and without the switch a request for a security key is refused at once.
  A module that handles each kind of event must add `WebViewEventKind.SecurityKeyRequested` and `WebViewEventKind.SecurityKeySettled`.
  An app's own test doubles must add `answerSecurityKeyAsync` to `IWebViewHandle`.
- The rules for service workers are in place before any is allowed (#1415).
  Websites still can't register one.

## 0.0.90

**Quitting**

- When the app can't quit or close a window within two seconds, it says why; a save that fails is shown in the same place (#1583).
  "Quit now" ends the app and waits three seconds at most for the runtime, and "Close now" closes only that window.
  Either can lose what isn't saved.
  An app's own classes and test doubles must add these members, or they no longer compile: `powerMonitor` to `IElectron`; `saveToCloseAsync`, `refresh` and `coverAsync` to `ICloseGuard`; `stay`, `exitNowAsync` and `watch` to `IQuitHost`; `endNowAsync` to `IRuntimeLauncher`.
  `IQuitHost.stopAsync` takes two signals after the policy, and answers with a `StopResult` instead of a boolean.
  `OpenWindow.saveAsync()` takes no kind any more and only saves: a caller that closes a window itself first checks that `askAsync()` answers `true`.

**Web views**

- A module hears when a video of its web view moves into picture in picture and leaves it, from the new event `WebViewEventKind.PictureInPicture`.
  "Back to tab" brings the app forward with that tab, and a page an agent uses can't move a video there (#1512).
- A video of a web view can move into picture in picture from a row in its menu, and from a button on a playing video when the module's `webViews.json` has `"videoButton": true` (#1585).
  A module that handles each action of the page's menu must add `WebViewMenuAction.OpenPictureInPicture`.
- A web view whose silent or paused video is in the small picture in picture window doesn't go to sleep; `sleepAsync` and `findAwakeReasonAsync` can answer the new `WebViewSleepAnswer.PictureInPicture` (#1587).
  An app's own test doubles must add `canShowPictureInPicture` and `isShowingPictureInPicture` to `IWebViewMediaFlags`.
- A web view that comes back from its kept session, after a sleep, a restart, a copy or a move, stands at the same text again, also when its page adds something at its top while it loads (#1592).
  It does so when the page has that text only once; otherwise the view stands at the same distance from the top, as before.
- Cancelling a paused download no longer ends another one that runs (#1564).

**Modules**

- A module can offer entries of its own in the tray menu and the macOS Dock menu, such as a new terminal with one of the computer's shells, with `context.setLauncherEntries(entries)` (#561).
  An app with a `tray` list of its own shows them where it puts `{ "item": "entries" }`.
  An app's own test doubles must add `setLauncherEntries` to `IRuntimePartContext`.
- These entries stand in the Windows jump list too, also while the app doesn't run, each with an icon of its own if it has one (#561).
- A module can run a long query without holding other requests: its database's `readAllAsync` runs it in a thread of its own, with a connection that only reads (#1595).
  The member is optional in `IModuleDatabase`, so an app's own test doubles work without it.

**Windows**

- A click on a notification of the operating system opens it with no window open too, and new ones show then (#1531).
  The `open` function an app gives to `SystemNotifier` gets the whole `Notification` instead of its id, which is `notification.id`.
- A notification that waits for room no longer pops up after it was read or silenced, and a warning that takes the place of an information stays (#1539).
- Clicking through a list that opens in a preview tab, such as changed files, no longer flashes an empty page between two items (#1572).
- Next, Previous, Close and moving a tab go by the tabs that show, and the documents of a module that is off keep their tabs (#1538).
- A document that is opened or chosen shows when a dock is maximized, and a view opened in a dock that a small window closed opens it (#1533).
- In an app with browser-style tabs, a split window that opens under the mouse pointer shows each group's tabs above its own page at once (#1603).
- A setting opened from the window's search gets the keyboard on its own control, never on Reset, and the search offers only what Settings shows (#1544).
- In the window's search, Enter waits for the answer of the chosen filter, and a source that comes late is asked too (#1529).
- In the window's search, an arrow key right after a letter moves among the new answers (#1578).
- In a list in Settings, quick changes all count, and an open field stays with its item when the list changes (#1535).

**Building an app**

- With `NOLDOVA_DESKTOP_KEPT_ADDONS` set to a folder, a machine that builds often, outside GitHub Actions, keeps the Windows addons it compiled and takes them again when nothing they are made from changed (#1554).
- The packages need the UI kit, `@noldova/ui.components.angular`, in the range `>=0.0.135 <0.1.0`.

## 0.0.89

**Web views**

- A module can put a view to sleep with `handle.sleepAsync()`, which ends its page to give the memory back and keeps its session, so the view comes back at the same page and scroll, with Back and Forward (#1463).
  It answers `WebViewSleepAnswer.Asleep`, or the reason why the view stays awake, such as sound, typed text or a pop-up; `handle.findAwakeReasonAsync()` tells the reason without ending anything.
  "A sleeping view" in `WEB-VIEWS.md` has the rules.
  An app's own test doubles must add `sleepAsync` and `findAwakeReasonAsync` to `IWebViewHandle`, and `isCurrentlyAudible`, `isDevToolsOpened` and `closeUnlessRefusedAsync` to `IWebViewContents`.
- A page goes on running when its tab moves to another group or a dock: its script, video and sound go on, typed text, scroll and focus stay, and the site gets no request (#1326).
- On macOS, Cmd and the mouse wheel or two fingers on a trackpad zoom the page under the mouse, as Ctrl and the wheel do on Windows and Linux (#1424, #1532).
- `clearProfileAsync` takes the kind `WebViewDataKind.SavedFiles`, which clears only the pictures, scripts and other files that the profile's sites saved (#1502).
  Clearing a profile or a site also removes the engine's compiled copies of the sites' scripts.
  A module that handles each kind of data must add this one.
- `startsFresh` in `openAsync` opens a view without the session kept under its `sessionKey`, which goes for good, as for a tab that must come back at its address alone (#1522).
- `removeKeptEntriesAsync` takes every host that `URL.host` gives, such as one with an underscore, which it refused before (#1521).
- The last words a person typed in a page are in its kept session, also when a save was already due (#1522).
- A view whose kept page may not open yet keeps its session, and a page the person asks for loads on top of the kept ones, so Back still leads to them (#1226).
- A module can tell a site that couldn't be reached from one its view doesn't allow: a refusal carries the new `isUnreachable` (#1494).
- `handle.watchLink` no longer goes on naming a link after the mouse left it quickly (#1503).
  `hasLinkAsync` of `IWebViewContents` takes the debugger sessions of the page's other frames as its third parameter.
- Saving from a web editor works where it did nothing before: web views have no `showSaveFilePicker`, `showOpenFilePicker` and `showDirectoryPicker`, so a site saves with a usual download (#1526).
  The window's own pages don't have these functions either.
- A site can no longer change the number on the app's icon: web views have no `navigator.setAppBadge` and `navigator.clearAppBadge` (#1546).
- Web views have no FedCM; sites use their usual sign-in.

**Windows**

- `dimmed` of a document's options and updates dims its tab and says why, such as for a page that sleeps (#1463).
- A tab gives the keyboard back to its web page when the person was in the page last, and to the control beside it when they were there last (#1545).
- A command chosen from a page's menu or from the window's search keeps the focus it gives, such as to a find field, instead of losing it to the page (#1516).
- Menus and lists show above a native view that covers a part of the window, in a layer of their own (#758).
  An app's own test doubles must add `createLayer` to `IElectron`, and the handler of `setWindowOpenHandler` in `IWindowContents` now receives the request.
- `openBrowserLink` of a window part gets `isStartup`, `true` for the link that started the app (#1511).

**Runtime**

- A module can see when the newest checked backup of its database was made, with `findCheckedBackupAsync()` (#1506).

**Building an app**

- The packages need the UI kit, `@noldova/ui.components.angular`, in the range `>=0.0.133 <0.1.0` (#1518).

## 0.0.88

**Web views**

- Each web view profile has an HTTP cache of its own, so a site opens faster when the person comes back to it, also after a restart (#1482).
  The app's manifest can name its size, `desktop.product.webCacheSize`, in megabytes from 10 to 1000; without it a profile's cache may take 100.
  Clearing a profile or a site clears its files too, and the answers of local addresses, and those that came through a proxy, are never stored.
  An app's own test doubles must add `cacheSize` to `IWebViewEngine`, and `onResponseStarted` and `clearAnswersAsync` to `IWebViewSession`.
- On a Mac, a swipe sideways with two fingers over a web view reaches a module that has `"history": true` as a `History` event too, with an arrow that shows before it which way it goes (#1473).
  A test double of `IWindowContents` that lists the events of `on` must add `input-event`.
- `historyOf` in `openAsync` opens a view with a copy of another open view's history, its place in it and its scroll position, as a browser duplicates a tab (#1453).
  The copied page loads with `handle.navigateAsync(url, { isOpening: true })`, with `keepsAsking` too when an agent has controlled the other view, and with `opensLocal` for a page on this computer or its network; without `isOpening` the URL loads instead.
  Form text comes along only from a view opened with `keepsFormText` or a `sessionKey`.
  "A copy of another view's history" in `WEB-VIEWS.md` has the rules.
- `handle.setZoomsAsync(zooms)` gives a view the zoom of each site, which a page has from its first frame on, and the zoom the reset keys go back to (#1459).
  The `Zoom` event says with `bySite` that the page's site brought the zoom.
  An app's own test double of `IWebViewHandle` must add `setZoomsAsync`.
- While the person has paused a page in its developer tools, an agent's input fails at once with the new `WebViewFailureKind.PagePaused`, instead of waiting (#1472).
  A module that handles each kind of failure must add this one.
  `webViews.json` can no longer declare methods of the `Debugger` domain.
- A key an agent sends never counts as the person's (#1472).
- Back is no longer active on the first page a web view shows, where it led to the empty page a view starts at (#1488).
  An app's own test double of `IWebViewContents` must add `removeHistoryEntry`.
- Web views have no `navigator.serviceWorker`, so a site no longer waits for a service worker that never starts (#1481).

**Windows**

- `WindowPartTokens.windowInFront` tells a window part whether the app's window it is in is in front, also while the focus is in a web view (#1489).
  A test double of `IMainProcessWindow` that lists the events of `on` must add `blur`.

**Runtime**

- A module can add a function of its own to its database with `addFunction(name, action)`, which its statements then call like SQLite's (#1487).
- The runtime still notices that the app that started it has gone after a check for it failed once (#1498).

**Building an app**

- The packages need the UI kit, `@noldova/ui.components.angular`, in the range `>=0.0.130 <0.1.0` (#1479).

## 0.0.87

**Web views**

- A module whose `webViews.json` has `"history": true` moves its pane through its web views' own history: the mouse's back and forward buttons, the system's keys and commands for them and macOS's swipe between pages reach its window part as one `History` event for each press (#1434).
  Without it nothing changes.
- A view opened with `developerTools: true` lets the person open developer tools on its page, in a window of their own with the app's look (#1464).
  An app's own test double of `IWebViewHandle` must add `openDeveloperToolsAsync`, `closeDeveloperToolsAsync` and `hasDeveloperTools`.
- `removeKeptEntriesAsync(profileKey, { hosts, addresses })` in a module's runtime part takes single sites and pages out of the sessions kept for its web views, so what a person removes from their history is gone there too (#1462).
- Web views have no `WebTransport`: it isn't defined, so a site uses its other way (#1469).

**Building an app**

- `package-smoke` checks a Windows app that starts with its tray icon off to its end with its last window, instead of waiting for a notification that never comes (#1475).

## 0.0.86

**Web views**

- A typed address loads again while another tab's page, or a frame in it, has crashed, and a page with a crashed frame no longer ends the app (#1461).
- Web workers from a `data:` address and workers that a worker starts run, and can load what their page may load (#1447).
- Web views have no shared workers: `SharedWorker` isn't defined, so a site uses its other way (#1437).
- `handle.watchLink(listener)` tells a window part the address of the link the person points at or reached with the keyboard in a web view, also in its frames, with the mouse's place, so the part can show where the link goes (#1438).
- `clearProfileAsync(profileKey, kinds?)` takes the kinds of data to clear, `WebViewDataKind.SiteData` and `WebViewDataKind.Permissions`, so a module can clear what sites saved and keep the person's answers to them (#1442).
  Without them it clears everything, as before.
- When a page takes the focus while a module works in it, the focus goes back to where the person went last, and a dock that hides afterwards gives it back to the person's place too (#1445).
- After a restart, every open tab keeps its Back and Forward list, however many tabs are open (#1452).
  The limit of 200 kept sessions for each module counts only those that belong to no open tab.

**Windows**

- `IWindowPartContext` has the new `openDialogAsync(load, initialFocus?)`, with which a part's command opens a small dialog of the part's own (#1448).
  An app's own test double must add it.

**Runtime**

- An app that quits right after it opened no longer leaves its runtime running for another 30 seconds (#1446).

**Browser apps**

- An app that names a `browserModule` can be the system's default browser for HTTP and HTTPS links (#1439).
  The module's window part gets each link through `openBrowserLink(address)`, and learns through `defaultBrowserChanged(http, https, askAsync)` whether the app is the default and how to ask for it.
  Installing the app leaves the choice to the person.

## 0.0.85

**Web views**

- Web workers that a page starts from a file or a `blob:` address run again (#1428).
- A page's `alert()`, `confirm()` and `prompt()` wait in a box over that page only, which names the site, so the rest of the window stays usable (#1394).
  Only the person answers it, so no module may declare `Page.handleJavaScriptDialog` any more.
- Reload on a page that came from a sent form asks the person first, and sends the form again only after their yes (#1405).
  `WebViewBoxKind` has the new value `SendAgain`, which an app with its own box must show.
- Pages follow the look the app shows, light or dark, and change with it without a reload (#1402).
  `IThemeHost` has the new field `themeSource`, which an app's own test double must add.
- A public website no longer makes macOS ask whether the app may find devices on your networks (#1411).
- An app says that a page asked for something it can't use only when the person's own press caused it (#1421).
  What a page asks for by itself is refused in its console only, so a module's test that expects `RequestRefused` without a press must change.
- A page that the window or a module's window part focuses for the person keeps the focus, also while the module's own call to it is open, such as after an entered address, an allowed question, a closed dialog or F6 (#1430).
  An agent's input or a script in a page can't take the focus from a person who just left the page for another part of the window.
- A key that a module sends to a page is answered once the page has handled it, so what the module reads next is the page after that key (#1426).

**Windows**

- In an app with browser-style document tabs, the pages reach the window's edges, and each page of a split window has its tabs above it in the window row (#1425).
- `DocumentContribution` has the new `loadWhenNone`, what the window shows while no document is open (#1412).
  `IWindowPartContext` has the new `hasDocuments` and `closeWindowAsync()`, which an app's own test double must add.
  "No modules" shows only in an app without modules.
- On macOS, a window that closed without a document no longer comes back at the next start once the person opened a new one (#1417).

**Settings**

- `desktop.openSettings` with `{ "page": …, "setting": … }` opens Settings at that setting (#1400).
- One option of a `Choice` setting can show only in some apps, with `shownWith` (#1413).
  `BrowserModule` is a new condition beside `PermissionsModule` and `NoBrowserModule`.
- An app can start with its tray icon off, by naming `desktop.trayIcon` in its `desktop.settingDefaults` (#1427).
  On Windows and Linux such an app ends with its last window.
- A module that looks for newer versions of the tools it uses declares `"toolUpdates": true` in its `module.json`, and Settings then says that such modules follow the same choice (#1401).
  An earlier Noldova Desktop's build refuses the field, so the module moves its lowest Noldova Desktop version to this one in the same change.
- The line a module shows under a setting has a place of its own, and four texts in Settings fit every app (#1401).

**Apps**

- The app goes on looking for a newer version while an update is ready, and the ready one stays installable until the newer one has passed every check (#1403).
  `IUpdater` has the new members `formatHeldPath`, `holdAsync`, `dropHeldAsync` and `dropPackageAsync`, and `INativeUpdater` has `setFeedURL`, which an app's own test doubles must add.
- An update goes on when the app's runtime ends before it answers the stop (#1396).
- On Windows, a folder or file that was replaced by another one is no longer taken for the one before (#1393).

**Packages**

- `release-app.yml` no longer installs the macOS package on a hosted Mac before it publishes (#1398).
  A caller that sets `installer-runs-on-macos-arm64` or `installer-runs-on-macos-x64` must take it out.

## 0.0.84

**Web views**

- A right click on a page opens a menu that Noldova Desktop draws, with rows for a link, a picture, selected text, a text field, a video or sound, and the plain page (#1352).
  A row that can't do anything there is left out.
  The new menu place `desktop.page` takes groups from the module that holds the page's view, and only from that one.
  `WebViewContextMenu` has the new `number`, and `actOnWebViewMenu` takes it.
- After that menu closes, typing goes on in the field it was opened on, also inside a frame (#1376).
- A typed address, Reload, Back and Forward work again on a page that stopped responding (#1363).
  Only the person's own load ends such a page, and a page that answers is never touched.
  A test double of `IWebViewContents` needs three new methods: `isLoadingMainFrame()`, `sharesProcess()` and `endProcess()`.

**Apps**

- On macOS, "About" in the app menu opens the app's own About page (#1378).
  Bringing a window forward also shows an app again that was hidden with Command+H.
  `IApplicationHost` has the new required method `show`, which an app's own test double must add.
- A refused update check no longer ends the engine's network process, and the app no longer sends reports about failed requests (#1379).

**Packages**

- Every package holds the license texts of Electron and Chromium in its `licenses` folder, now also on macOS (#1373).
  Packaging fails when one of them is missing.
- The packages need `@noldova/context` packages from 0.0.24 instead of 0.0.23 (#1360).

## 0.0.83

**Saved sign-ins**

- A locked or missing keyring no longer costs a person their saved sign-ins (#1353).
  Where a profile holds sign-ins that the system's key protects and this start can't open them, on Linux and macOS, its sites open in a temporary session for that start, and the saved ones stay as they are.
  A line above the page tells the person, and also when their system can't protect saved sign-ins.
  In a temporary session, clearing one site and asking which sites store data answer `Unavailable`; clearing the whole profile empties both sessions.
  An app's real-app tests on Linux should start it with `--password-store=basic`; without it, the line can show on a machine whose keyring gives no key.
- On Linux, the engine asks for the keyring only once at a start (#1353).
- On a Linux desktop the engine doesn't know, such as Sway or LXQt, secrets and kept sessions are saved when the keyring is open, where they were refused (#1362).
  The key the engine really uses decides, not the desktop's name.

**Web views**

- A PDF shows in the engine's own viewer: the person scrolls, zooms, searches, selects, copies, prints and saves it, also a form they filled in (#1347).
  A view an agent controls shows none, and its `State` event says so with `isPdfHidden`.
  A PDF with changes the person hasn't saved keeps its view from an agent, as `UnsavedPdf`.
- A key or text a module sends to a web view reaches the field focused in a frame of another site, and text no longer ends the page's process there (#1343).

## 0.0.82

**Web views**

- A page can ask the person for the camera, the microphone, and to read what they copied (#1313).
  A module turns it on with `permissions` in its `webViews.json`; without it, everything stays refused, as before.
  The module's window part shows the question it gets as `PermissionRequested` and answers it with `answerPermissionAsync`.
  A page an agent controls gets none of it, and an earlier answer doesn't count in a page an agent has controlled.
  A module whose tabs come back after a restart says with `keepsAsking` which of them must ask again.
  An app whose module names the camera or the microphone gets the two entitlements and their reasons in its signed Mac package; every other app gets neither.
  "Asking the person for a page" in `WEB-VIEWS.md`, `PERMISSIONS.md` and `BUILD.md` have the rules.
- A page plays no sound before the person has pressed or typed something on its site (#1334).
  A video without sound still starts by itself, and an agent's click doesn't count.
- In an app that is a web browser, an address on this computer or its network opens when the person opens it, and a page from the internet still can't reach it (#1340).
  A window part says so with `handle.navigateAsync(url, { opensLocal: true })`; every other app stays as it was.
- The new event `FilesGiven` tells the owning window part when a page got its files, with only the page's origin (#1331).
  A second press on a page's file button while its window is open does nothing, where it was reported as a refused file chooser.
- On a Linux system whose locale names no language, a page reads the languages "en-US" and "en", where one of them was "c" (#1338).

**Starting and quitting**

- On a full disk, the app says so, names the drive and how much room it needs, and says what to do (#1317, #1342).
  A module whose database can't be opened for it says the same, and so do the daily backup and the restore.
  When the app can't start because its profile can't be written, a message box says why, where the app quit without a word.
  `IMainProcessEnvironment` has the new member `profiles`, which a test double must add.
- Quitting in the first moments after the launch no longer takes 5 seconds (#1316).
- A runtime that no window has reached ends once the app that started it is gone, instead of staying for 20 seconds (#1321).
- `runtime.log` names a module whose stop takes longer than 5 seconds, and says when it ended (#1311).

**An app without agents**

- An app whose `product.json` names no `permissionsModule` has no "Stop agents" and "Resume agents", and their key is free (#1322).
  A `product.json` whose `tray` names `agents` without a `permissionsModule` is refused at the build.

**Other changes**

- On macOS, only the person can open the app's own downloads folder, as on Windows since 0.0.81 (#1310).
- The packages need the packages of `@noldova/context` from 0.0.23 and the kit, `@noldova/ui.components.angular`, from 0.0.125 (#1355, #1319).

## 0.0.81

**Web views**

- A module can let a person give its pages files, with `"fileUploads": true` in `webViews.json` (#1247).
  A page gets a file only through the person's own choice, drop or paste, never through anything an agent sends, and never while an agent controls the view.
  Before a page gets a folder, the person is asked, and the question names the site that asks.
  A refused folder reaches the module as `RequestRefused` with `droppedFolder` or `folderWithoutSite`.
  "Files for a page" in `WEB-VIEWS.md` has the rules.
- An app keeps running when a page meets a certificate that isn't trusted, and the connection stays refused (#1301).
- Sites open only while the browser's sandbox is on; where the system refuses it, a notice says why and what to do (#1280).
  A start with `--open-sites-without-sandbox` opens them anyway, for that start only; `WEB-VIEWS.md` says what it risks.
  An app whose real-app tests open sites on Linux must start it with that switch, because Playwright's Electron launcher turns the sandbox off unless `chromiumSandbox` is set.
  `WebViewOriginCheck` takes an optional third parameter, `areSitesOpen`, and `ICommandLineHost` has `hasSwitch`.
- A page's own copy button works, without a question, right after the person's own press in that frame (#1293).
  Text, cleaned HTML and pictures can be copied; reading the clipboard, raw formats and copies from a pop-up stay refused.
  An agent's input never lets a page copy.
  "Copying from a page" in `WEB-VIEWS.md` has the rules.
- On Windows, only the person can open the app's own downloads folder, where a download is written before it's saved (#1296).

**Building an app**

- An app can say that it is a web browser itself: `browserModule` under `desktop.product` names the module that makes it one (#1297).
  A setting with `"shownWith": "NoBrowserModule"` is hidden in such an app, and a link's menu says "Open in your default browser".
  The app's entry must pass `productIsBrowserApp` as `isBrowserApp`, and window parts read it from their context.
  A test that uses `FakeWindowPartContext` and reads `isBrowserApp` must answer it, and an own stand-in for `IWindowPartContext` needs the new member.

**The window**

- The button of a system message box says "OK" on Linux too, where it said "Ok".
- `@noldova/desktop.window` takes the kit, `@noldova/ui.components.angular`, 0.0.123 or later as its peer, in place of 0.0.120 (#1284).

## 0.0.80

**Building an app**

- `package` bundles the code of the `@noldova/` packages into a few files per package, so an app starts sooner (#454).
  With TeamRun, the open chat's messages showed 38% sooner on Windows, 40% on Linux and 32% on macOS.
  Development builds and the packages as published stay as they are, and a module from a package needs no change.
- Every package still has one copy, and licence comments stay.
  Packaging names each package it bundled, and each one it left as it is, with the reason.
- An error's stack names the `.ts` file and line in a packaged app.
- A file that a module's code starts or reads by its path keeps its place when the code gives its name in full, such as `new URL("./filter.worker.js", import.meta.url)`.
  `MODULES.md` says which other ways of writing a path are seen.
- `package:smoke` fails when the installed app holds a source file twice.

**Updates**

- The Debian package recommends `pkexec`, which an app needs to install its own update (#1278).
- An app looks for `pkexec` at each update check and each install, so installing it while the app runs is enough (#1279).
  In code, `DebianHandoff` takes a function that finds `pkexec`, and `UpdateController` one that gives the refusal, each in place of a value.

## 0.0.79

**Settings**

- A module's setting can show only in an app that has a permissions module: `"shownWith": "PermissionsModule"` in `settings.json` (#1249).
  In any other app it is hidden from the person only; its value and the module's own use of it stay.
- A module's setting can show only while another of its settings has a certain option: `"shownWhile": { "setting": "notes.heading", "value": "Own" }` (#1269).
  It comes and goes at once and keeps its value while it is hidden.
  The new constructor argument of `SettingDefinition` is last and optional.

**The window**

- An app can leave out the left dock's button in the title bar, Back, Forward and Settings beside it, and the status bar, with `titleBarLeftDock`, `titleBarNavigation` and `statusBar` under `desktop.product` (#1260).
  Without a status bar, the title bar's end shows an update, the bell while a notification is unread, and modules that didn't start.
  A module's own status bar items show nowhere in such an app.
- **Keyboard shortcuts** leaves out a command that runs only with arguments, which the command says with `needsArguments` on `CommandContribution` (#1254).
- The question about running work, before quitting or an update, comes in the system's message box when the window can't show it within 5 seconds, such as behind a page that fills the screen (#1231).

**Web views**

- A module can name the browser its web views present: `"browser": { "name": "SampleBrowser", "version": "1.2.3" }` in `webViews.json` (#1271).
  Sites then get the user agent form of other Chromium browsers, without the app's or Electron's name.
  In an app where several modules open web views, pop-ups and shared workers present the browser named last.
- A view that doesn't take files refuses every file chooser and every dropped file in all of its frames and pop-ups, and the pointer shows that a file can't be dropped (#1257).
- A view with a `sessionKey` keeps no form text of a page that held a password, card or one-time code field, or that a sent form loaded; it keeps the page's address and title (part of #1226).

**Secrets and files**

- A secret saved on Windows is reported as saved only once the key that opens it is on the disk (#1217).
  Only in the first seconds of an app's very first start can a save take up to about 10 seconds; the window, other modules and quitting don't wait for it.
- A file a person picks for a module is refused when it is one of the app's own databases, so the runtime keeps SQLite's lock on it (#866).
  An app that constructs `FileGrantTable` itself must pass the `DataDirectory` in place of the staged folder's path.

**Building an app**

- Release files are named with only the characters GitHub keeps, so an app whose name has a space can publish: "Sample App" gives `SampleApp-1.2.3-windows-x64.exe` (#54).
  Names of letters, digits, `.`, `_` and `-` stay as they are, and so does the app's own name.
  A build refuses an app's name without a letter from A to Z or a digit.
  An app whose name has a space moves its pin of `package-app.yml` together with `desktop.build`: with the old workflow and the new build, "Check the release files" finds nothing and fails.

## 0.0.78

**Electron 45**

- Noldova Desktop runs on Electron 45.8.2, with Chromium 156 (#1212).
  An app that ships its own copy of the spelling dictionary for Linux needs the new file, `en-US-10-2.bdic`: with the old one the engine marks no word.

**Secrets**

- A keyring that hasn't answered yet, such as while it asks for its password, holds up nothing but secrets (#1212).
  A module's save or read waits until the keyring has answered and then works without a restart; the window, the settings and the other modules start and go on, and a quit or an update doesn't wait for it.
- A module that reads a secret while it activates should do so beside its activation, since that read can now wait for the keyring.
- Without a keyring on Linux, a secret is refused, never saved with a key that is the same on every machine (#1212).
- A secret that can't be saved says what wasn't saved and what helps, in words for Linux, macOS and Windows (#1212).
- `ISecretStorageHost` has the three asynchronous calls of Electron's `safeStorage`; the three old ones are optional and deprecated, and go with Electron 46.

## 0.0.77

**Web views**

- Input an agent sends never pastes, copies or cuts what the person copied or selected (#1256, #1255).
  A module's call that would do so fails as `ClipboardRefused`, a new `WebViewFailureKind`, and the page gets nothing.
  The person's own keys, presses and menus stay as they are.

**Window**

- "Copy as Markdown" and a module's other rows for selected text ask the part the selection starts in, as "Copy" does (#1239, #1233).
  A part that draws only some of its rows answers with the whole text, or has nothing copied, never only the rows in view.

## 0.0.76

**Window**

- A command a person starts by a shortcut in a page's full screen runs once the window has left full screen, so the focus it moves stays where the command put it (#1223, #901).
  The same goes for a close request, the question on quitting and a failed update.
  A page that hangs or is gone holds nothing up.

**Web views**

- A view that gets no page within 15 seconds is closed, and `main.log` names it, instead of staying blank for good (#1229, #300).
  The navigation that waits fails with `WebViewClosedException`, and the module gets the view's `Closed` event.

**Linux**

- The app quits instead of crashing when the system stops all of its processes at once, as a logout or a shutdown does (#1227, #552).
  `IApplicationHost` has a new event for it, and `ICommandLineHost` has `removeSwitch`.

## 0.0.75

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.118 with this version: `@noldova/desktop.window` peers on the kit at 0.0.118 or later, below 0.1.0 (#1211).

**Web views**

- A page's pop-up closes when it moves on to a site its view doesn't allow, instead of staying open and empty (#1216, #1014).
  The window part of the view's module learns which site it was from the new event `PopUpRefused`, which holds the site's origin and never the page's address.
  A module must keep that site out of what a tool answers; one built before this event ignores it.
- A module is told at once of the first refusal after each press of the person in a view, and after each load the app starts, also when another came less than a second before (#1222, #659).
  Before, a second refused download within a second went unnoticed.
  The other refusals of a second come as one event at its end.
- An agent's click gives a page's field no `blur` any more on a page that never stops loading, after one of its loads was refused (#1218, #1215).

**Settings**

- A setting that couldn't be saved as the app quit is told at the next start, with the notification "Couldn't save a setting" (#1221, #1129).
  Before, the start showed the last saved value without a word.
  A setting saved since isn't named, and a start by the command line alone doesn't tell.

## 0.0.74

**Go to this version from 0.0.71, past 0.0.72 and 0.0.73.**
In those two, a person's click in a web view could be lost (#1205, #1172).
The notes of both still apply, with what an app or a module must do for them.

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.116 with this version: `@noldova/desktop.window` peers on the kit at 0.0.116 or later, below 0.1.0 (#1197).

**Web views**

- A person's click in a web view is no longer lost when it comes just as the app sends on an earlier one it had held back, which could happen since 0.0.72 (#1205, #1192, #1172).
  One rule now tells every mouse event of a view apart, the person's, an agent's and those the app sends on; `documents/WEB-VIEWS.md` describes it.
  What the person does next in a view waits until the click before it has gone in, for 5 seconds at most.
- An agent's press is refused as `Unavailable` when the page scrolls or shows another document while the press waits its turn, so its sender learns that it didn't go in (#1205).
- An address opened just as an earlier page appears is no longer lost when a click or key comes before it answers (#1208, #1206).
  A link the person follows there still wins, as do Stop, back, forward, reload and another address.
- A web view's page no longer crashes when an app opens an address, or goes back, forward or reloads, while an earlier page is still arriving, after an agent worked in that view (#1204, #1194).
  A small risk stays when a page starts a load itself and another one follows within milliseconds.
  While a page loads, and after it until an agent's next call, `document.hasFocus()` can read false in a view the person's focus isn't in.

**Module databases**

- A running module whose database turned out to be damaged can offer the restore itself (#1203, #1201).
  The database's `findRestorableAsync` answers when the newest checked backup was made, or null without one, and the module's window runs `desktop.restoreDatabase` for its own database, which asks the person first.
  As before, only a module whose runtime part sets `settlesRestore` can be restored.

**The window**

- Desktop's own questions put their buttons in one order: Cancel or Close first, and the main button last, at the right (#1209, #1171).
  Only the question about a window that hasn't finished saving has "Close anyway" first and "Keep open" last, since "Keep open" is its main button.
  The button that has the focus as a question opens stays the same, and Tab follows the new order.

## 0.0.73

A module or an app must act only in this case:
- Code with its own implementation of one of these interfaces, such as a test's stand-in, follows the change:
  - `IBackgroundSaves` has the new call `eraseDeletedAsync` (#1187)
  - `setPath` in `IApplicationHost` also takes `downloads`, and `defaultSession` in `ISessionHost` also tells of the downloads that start, as the new `IDownloadHost` says (#1185)

**Web views**

- An agent's press is no longer lost when it crosses a press of the person that the app holds until the window has answered (#1193, #1191).
  Both presses reach the page, each at its own point.
- A download that is refused no longer touches the person's downloads folder, not even for a moment (#1185, #1180).
  The engine starts each download in a folder of the app's own that only the person can read, and an allowed download goes to its place from there, with its name, its mark as a file from the internet and Resume as before.
  When that place is on another drive, a download stops after 64 MiB while its save dialog is open, and goes on once the person has chosen.

**Module databases**

- A module can erase what deleted rows left in its database's file: `IBackgroundSaves.eraseDeletedAsync` rewrites the file, empties its log and answers with an `EraseOutcome` (#1187, #1166).
  Only `Erased` says that neither holds the deleted text any more.
  New saves wait meanwhile, about 2 to 7 seconds for 900 MB and minutes for 10 GB, so a module calls it only when a person asks for their data to be gone.
  Backups made earlier still hold the deleted text.
- The documentation no longer says that `secure_delete` or `reclaimSpaceAsync` alone removes all of a deleted row's text from the file (#1187).

## 0.0.72

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.115 with this version: `@noldova/desktop.window` peers on the kit at 0.0.115 or later, below 0.1.0 (#1149, #1162, #1177).
  An app or a module that still imports the kit's `ConfigurationTableRowActionsDirective` changes the name to `ConfigurationTableRowActionsComponent`, as the kit's notes for 0.0.113 say.

A module or an app must act only in these cases:
- A module that calls `PseudoTerminal.readForegroundProcessAsync` and takes its null on Windows to mean that Windows can't be read changes that: it now gets the program the shell runs there, and null at the prompt (#1181).
- Code with its own implementation of one of these interfaces, such as a test's stand-in, follows the change (#1172):
  - `sendMouseEvent` in `IWebViewContents` answers a promise of whether the page's answer was waited for, and also takes a `mouseMove`
  - `on` in `IWindowContents` also takes the event `before-mouse-event`

**Terminals**

- On Windows, `PseudoTerminal.readForegroundProcessAsync` answers the program the terminal's shell runs, with its full path and its command line, and null at the prompt (#1181, #583).
  Null also stands for a command the shell runs itself, such as `dir`, and for one of Git's own programs in Git Bash, such as `vim`; a program that `start /b` left in the console counts until it ends.
- On Windows, stopping a terminal takes about 1.4 seconds instead of 5.5 when a program that let go of its console runs on (#1164, #1112).
  The program stays open, and nothing the shell wrote is lost.
- On Windows, the start after a crash no longer ends the apps the person had opened from a terminal, which could hold unsaved work (#1163, #1116).
  It ends the terminal's shell and console programs, as a terminal's stop does.
  For a program that a version before this one started, it leaves running what that program had started, and names it in the log.

**Web views**

- A click, a double click or a drag in a page is no longer lost when the page has just moved in the window and the window is busy (#1172, #1160).
  That holds in a frame of another site too, such as an embedded sign-in box.
  When the view moves, the page scrolls or another document shows before such a press can reach the page, the press is dropped rather than sent to a wrong place.

**Saving and stopping**

- A changed permission, setting, secret, recent command or window state whose save fails while the runtime stops is tried once more, so a denial made right before the end isn't lost (#1158, #1157).
  With a database that another program locks the whole time, a stop can take up to 30 seconds longer.
- A recent command whose save failed is saved with the next one, or as the runtime stops (#1159, #1157).
- When a stop begins while data of an earlier release is moved aside, the runtime starts no module and no daily backup any more, and closes the new database (#1165, #1137).
  `ModuleHost.activateAsync` takes an optional `goesOn` for that, asked before each module.

**Updates**

- On Windows, a check for updates no longer fails when the system refuses its connection with `net::ERR_NO_BUFFER_SPACE`: it is made again, three times in all (#1178, #1175).
  The download of an update isn't covered.

**The window**

- With a contrast theme, a settings row or a shortcut opened from the search has an outline, since the system replaces the background that marks it (#1182, #1155).
- A shortcut found by the search is marked by the same rounded band as an open or pointed row (#1149, #1146).

## 0.0.71

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.111 with this version: `@noldova/desktop.window` peers on the kit at 0.0.111 or later, below 0.1.0 (#1141, #1140).

A module or an app must act only in these cases:
- Code with its own implementation of one of these interfaces, such as a test's stand-in, adds the new members; the packages' own fakes of the first two have them:
  - `confirmAsync` and `setSettingNote` in `IWindowPartContext` (#1138, #1094)
  - `repairWith` and `letGoAsync` in `IModuleDailyBackup` (#1144)
  - `tellUpdateFailure` in `IQuitPrompt` (#1150)
- A module that opens its own menu on a right click, or with the menu key or Shift+F10, no longer gets that press on text the person has selected, since the selected text's menu opens there instead (#1147).
  It adds its rows to the menu place `desktop.selection`, or registers a selection source for the element with `registerSelectionSource` to keep its own menu there.
- Code that uses the main process's update classes itself passes the new parameters of the constructors of `UpdateStop`, `UpdateWorkQuestion` and `UpdateController`, of `UpdateWorkQuestion.askAsync` and of `UpdateTargetConnector.connectAsync`, and no longer catches `WorkStartedMeanwhileException`, which is gone (#1150).

**Updates**

- "Stop the work and update" also stops work that starts after the answer, so the update no longer fails because of it (#1150, #1142).
  "Wait, then update" still stops nothing: the question stays open and lists the new work, and the person can still choose to stop it or cancel.
- An update and the migration right after it need the free space of one copy of a database, not two, when nothing changed in between (#1151, #810).
  An update with too little space says how much it needs and how much there is before it changes anything.
- When an update fails after the person chose to install it, a dialog says so at once, with the reason and Try again (#1150).
- Programs that keep an update from going on are named, not only numbered, and what couldn't be saved is told without a path (#1150).

**Backups and restoring**

- When a module can't start because its database is damaged, the person can restore the last backup that passed its check, from the module's card, its page in Modules or the notice (#1094, #1034).
  The damaged file stays in the data folder, and a restore that fails leaves the module the database it had.
  It is offered only for a module whose runtime part sets `settlesRestore`; the part then reads its database's `restoredFrom` and calls `settleRestored()`.
- The notice about a damaged database has a button that opens the backups folder, and no longer shows a path (#1094).
- A module can have each daily backup compared with the older ones, and bring back what its database lost although SQLite's check passes, with `dailyBackup.repairWith(repair)` (#1144, #1034).
  An older backup then stays as long as it has something the others lack, three at most beside the newest.
  The status lists them in `held` and says in `stoppedSince` since when no newer one could be made, and `dailyBackup.letGoAsync(ids)` deletes those the person agreed to.
  Once a module has given a comparison, it gives one on every start, as `MODULES.md` says.
- When two programs open the same database at once, the second reads the migration history again before each migration, so it no longer makes a backup under an old position, which could drop a real recovery copy (#1145, #808).
- On Windows, a start no longer fails because another program, such as a virus scanner, holds a backup's temporary file (#1145, #808).

**Terminals**

- What the shell of a lasting terminal started ends with the terminal, also when it ignores the hangup (#1130, #1110).
- `PseudoTerminal.stopOutcome` says how a stop ended: `Ended`, `Forced`, or `MayStillRun` when a process may still run or the runtime can't tell (#1139, #1081).
  `stopAsync()` answers as before.

**The window**

- A right click on selected text in a module's panel opens a menu with Copy and Copy as Markdown; the menu key and Shift+F10 open it too (#1147, #1125).
  Modules add rows to it through the new menu place `desktop.selection`, and a row gets the selected text only when the person presses it.
  Text fields, and elements with a selection source of their own, such as a terminal, keep their menu.
- A window part can ask the person before something can't be undone, with `confirmAsync` and a `Confirmation` (#1138, #1034).
- A window part can show a line under one of its module's settings with `setSettingNote`, and a button beside it with a `SettingNoteAction` (#1094, #1144).

## 0.0.70

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.110 and `@angular/cdk` to 22.3.5 with this version: `@noldova/desktop.window` peers on the kit at 0.0.110 or later, below 0.1.0 (#1086, #1127).

A module must act only in this case:
- Code with its own implementation of one of these interfaces, such as a test's stand-in, adds the new member:
  - `watchDismissal` in `IWebViewHandle` (#1122)
  - `readSubsystem` in `IWindowsProcessApi` (#1123)

**Settings**

- The last change of a setting is no longer lost when the person quits, or closes the window, right after changing it several times or dragging a slider (#1126, #1124).
  The closing window sends the last change of each setting, and the runtime saves what it received before it ends.
- When a setting can't be saved, the person gets an error that names it, `desktop.settingNotSaved`, which goes away once a later change of it is saved (#1126).
  When that happens as the app quits, only the log names the setting (#1129).

**Web views**

- A module can close a list it has open over or beside a page when the person clicks or presses Escape in that page, with `handle.watchDismissal(listener)` (#1122, #1117).
  It waits for the next one only, and the page gets the click but not the Escape.

**Terminals**

- On Windows, stopping a terminal leaves the apps opened straight from its shell running, such as an editor, and doesn't wait for them (#1123, #1111).
  An app that attached itself to the terminal's console still ends with it, as `RUNTIME.md` says.

**Runtime**

- A runtime that is stopped just before its start ends removes its discovery file, and starts no backup work any more (#1126, #1136).

**The window**

- The settings' lists, a module's page, the search field in the title row and the search's filter pills use the kit's row and button sizes (#1086, #1078).

## 0.0.69

An app must act on one point:
- An app that moves to this version's `release-app.yml` locks this version's `@noldova/desktop.build` in the same change (#1113, #1101).
  With the build tool of 0.0.68, the release of an app that lists a module from an npm package stops at the install of its `.pkg`, and the workflow's own check doesn't see that before.

A module must act only in these cases:
- A module that lists downloads treats a `Paused` one that carries a `failure` as broken off by itself, not as paused by the person (#1105).
- A module that compares the text of a failed download's `reason` compares its `failure` instead, since some of the texts changed (#1105).
- Code that calls `IShellSaves.saveAsync` passes a `ShellSaveKind` instead of true or false (#1102).
- Code with its own implementation of one of these interfaces, such as a test's stand-in, adds the new members; the packages' own fakes have them:
  - `savedAsync` in `IModuleSettings` and `IPermissionsContext` (#1102)
  - `setDownloadsAsync` in `IWebViewHandle` and `IRuntimeWebViews`, and `allowDownloadAsync` and `removeDownloadAsync` in `IWindowWebViews` (#1105)
  - `readConsoleHost` in `IWindowsProcessApi` (#1107)

The kit stays at 0.0.109 or later, below 0.1.0.

**Downloads in web views**

- A module can have a download wait for the person when no press of theirs started it, with `downloadsWait: true` as it opens the view (#1105, #1083).
  Its state is `Waiting` until the module calls `allowDownloadAsync` or cancels it, one waits per view, and its file has no name a person could take for it until then.
  Without the option, a page may still start three downloads without a press.
- `handle.setDownloadsAsync(choice)` changes what happens with a view's downloads while it is open.
- With `downloadsNeedPermit: true`, the module's runtime part decides too, with `setDownloadsAsync` and a `WebViewDownloadPermit`; the stricter of the two holds, and the view downloads nothing before its first call.
- `navigateAsync` takes `countsAsPress` for an address the person asked for, so one file it leads to counts as pressed for.
- A failed download says why in `failure`: `DiskFull`, `NotSaved`, `Kept` or `Stopped`.
- `removeDownloadAsync` takes an ended download off the list and leaves its file, and `showDownloadAsync` also shows a file that was kept.
- The runtime part gets `DownloadsRunning`, so a module can report running downloads as work before the app quits.
- A cancelled download leaves no folder behind, and a file saved to another drive gets its name only once it is whole.

**Programs and terminals**

- A module can see and stop what its program left running after a clean exit, such as a server, with `OwnedProcess.left` (#1099, #1098).
  `LeftProgram.ended` says when it has ended, and `LeftProgram.stopAsync()` ends it, only while the runtime can prove that it is the program's.
- On Windows, a program that is still starting while its terminal is stopped no longer stays running with its folder held (#1107, #1100).
  A windowed app and a window that `start` opened are left alone, as before.
- On Windows, `PseudoTerminal.readCommandPromptFolderAsync()` answers the folder of the Command Prompt that waits for input, and `WindowsDriveReader` tells what a drive's name stands for, so a module can tell a local drive from a network one (#1091, #1088).

**Settings, secrets and permissions**

- Settings, secrets, remembered permissions and recent commands are saved off the runtime's event loop, so a slow disk no longer holds it up (#1102, #431).
  A setting takes effect at once; when it can't be saved, the last saved value is back.
  `savedAsync()` in a part's settings and permissions waits until the changes are on the disk, and fails with `ChangesNotSavedException` when they aren't.
- "Allow always" counts as remembered only once it is saved.
  A revocation or a "Deny always" counts at once, and the person gets a notification while one of them can't be saved.

**The window**

- A window no longer stays empty because of what its modules import: the build loads `@noldova/context.core` before anything else (#1114, #1108).
  An app's `src/main.ts` stays as it is.
- After an app's own update failed, its window says why before it is ready again (#1103, #387).
- The window no longer keeps the element that had the focus before a dialog, and with it a whole closed view, in memory (#1115, #1106).

**Releases**

- `release-install` needs no installed packages any more, so the `.pkg` of an app that lists modules from npm packages is installed and checked before its release is published (#1113, #1101).

## 0.0.68

An app must act on two points:
- An app moves to this version's `release-app.yml` and `@noldova/desktop.build` together; a release with an older build tool is refused before anything is built (#1055).
- An app moves `@noldova/ui.components.angular` to 0.0.109 with this version: `@noldova/desktop.window` peers on the kit at 0.0.109 or later, below 0.1.0 (#1095).

A module needs no change.

**Menus and the title bar**

- View lists the panels, with a check on each open one (#1087, #944).
  The setting "Panels in the View menu" (`desktop.viewPanels`) shows them in a submenu, the default, or in View itself.
  An app that hides `desktop.layoutViews` hides `desktop.viewPanels` too.
- An app can leave the window row's layout button out on macOS, with `hideMacLayoutButton` in `desktop.product` (#1087).
- File ends with Quit on Linux, with Ctrl+Q, and with Exit on Windows, in the new group `desktop.quit` (#1087, #553).
  No web view may declare Mod+Q on Windows or Linux.
- On Windows and Linux, Help ends with About, in the new group `desktop.about`; it opens Settings on the About page (#1084, #1074).
- An app can lay its document tabs in the title bar out the way browsers do, with `tabStyle: "browser"` in `titleBar`, and leave Panel actions out there with `panelActions: false` (#1095, #751).
  An app that sets neither keeps today's layout.

**The window**

- After the runtime started again behind an open window, every module's window part comes back.
  Before, one that asked for its open documents held up all the parts after it (#1080, #1077).
- A tab moved to another tab group stays at the place its content moved to meanwhile (#1060, #1047).

**For modules**

- A module can ask for a daily backup of its database, checked before the older one goes, with `dailyBackup.turn(true)` in its runtime part's context (#1056, #1034).
  It is off until the module asks.
- On macOS, `MacFolderWatch.open(folder, isRecursive, listener)` watches a folder without holding up its closing or the end of the process, in the new addon `folder-watch` (#1093, #1089).
- `listOpenDocumentsAsync` answers at once in a part that was active before the runtime started again; a part that asks before the saved layout was read gets `null` (#1080).

**Speed and quitting**

- Starting a program, ending it and noting that it still runs no longer wait for the shell database, so a slow disk doesn't hold up the runtime (#1090, #1079).
  A program whose record can't be saved runs on, and its record is written once saving works again.
  `ShellDatabase` has `shellSaves`, `ProcessSupervisor` has `saveRecordsAsync`, and `IShellSaves` and `ShellChange` are new exports.
- On macOS, the app quits without waiting for the system's file event service (#1092, #435).
  `UpdateBarrierWatch` has `pause`, and its constructor takes the platform as an optional last parameter.
- No terminal opens once an update is prepared (#1073, #1071).
- When the engine doesn't confirm a new web view's print rule in time, the log names each answer that is missing and how long ago it was asked for (#1075).

**Releases**

- A release for macOS installs its own signed `.pkg` on a GitHub-hosted Mac, starts the app, quits it and removes it before anything is published (#1055, #1045).
  When that fails, nothing is published; `BUILD.md` says how to run only that part again.

## 0.0.67

An app must act on three points:
- An app names Electron 44.13.3 in its own `package.json` to get its fixes (#1009).
- An app's root `package.json` needs a `description` of at most 80 characters and a `license`; packaging refuses an app without them, on every system (#1051).
- An app moves `@noldova/ui.components.angular` to 0.0.107 with this version: `@noldova/desktop.window` peers on the kit at 0.0.107 or later, below 0.1.0 (#1050).

A module needs no change.
A session of an app's own engine needs none either: the new members are optional.

**Web views**

- A module can let a page open a sign-in pop-up, with `"popUps": true` in its `webViews.json`: a small window over the app's window that keeps the page's opener, only on the person's own press, one at a time (#942, #878).
  Nothing of a pop-up reaches an agent's tools, and it closes with its view.
  A pop-up to a site the view doesn't allow isn't opened; the module hears of it as a new window.
- In a web view open to any public page, frames and `wss:` WebSockets reach public sites too, such as a payment frame; `ws:` still needs its site on the list (#1021, #1017).
- `LinkPressed` also comes in a web view that keeps to its allowed origins (#1026, #1023).
- A module can ask which sites the person used and which still store something, with `"privacy": { "siteUse": true }` (#941, #879).
- A web view asked for a second address just as its first page arrives no longer stays on the first page (#1030, #1015).
- Changing a site's privacy settings while one of its pages loads no longer stops that page's dialogs or an agent's running calls (#1007, #1003).

**Databases**

- A module can let its saves wait for the disk on another thread, so a slow disk doesn't hold up the runtime: `backgroundSaves` on `IModuleDatabase`.
  A save is still reported only once it's on the disk (#999, #998).
- A damaged database is named as such: the module says "Its database is damaged", and the notice comes at the first damaged read.
  `DatabaseDamagedException` is new for modules (#1027, #1020).
- The copy made before a database change goes after seven days with a good start and a full check of the current database (#1033, #1025).

**Windows and the search palette**

- When a window stops answering while the person has unsaved text, Desktop asks before it closes the window.
  A window part reports such text with `registerUnsavedText()` (#943, #853).
- A search longer than 256 characters stays editable, and the palette says why it doesn't search (#1032, #1024).
- A search that starts with a space reaches the modules as it was typed (#1016, #991).
- A hidden tab whose content moved meanwhile comes back at its new place, not at the old one (#1043, #1039).

**For modules**

- A runtime's process no longer stays when a file read never comes back, such as one on a network drive that stopped answering: it ends 3 seconds after its stop, and its log line names the exit code it would have had (#1012, #1005).
  A part that writes a file waits for the write in its own `deactivateAsync`, since the end can cut a write that nothing waited for.
- `context.updates` tells a runtime part when an update starts being prepared and when it is given up (#1046, #1044).
- A permission's answerer can read from `signal.reason` which decision ended the wait (#1010, #1008).

**Packaging and logs**

- On Windows, an app has one entry in the Start menu, right in the menu instead of in a folder, and an uninstall removes it; an update moves the earlier entry (#1052, #1053).
- A Debian package has its description and its license (#1051, #1054).
- Desktop moves to Electron 44.13.3, whose `fetch` no longer ends the process when a server closes the connection during an answer (#1009, #1006).
- Cleaning a very long line of a log takes milliseconds instead of seconds (#1022, #1018).
- `noldova-desktop-build install` no longer installs twice when npm rightly left out a small helper package (#1036, #197).
- When Windows' saved variables keep changing during the read, the diagnostics no longer name the wrong key (#997, #996).

## 0.0.66

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.104 with this version: `@noldova/desktop.window` peers on the kit at 0.0.104 or later, below 0.1.0 (#989).

A module needs no change.

**Web views**

- In dark mode, a page that sets no background now stands on white, as in Chrome, and no longer shows black text on the app's dark color (#992, #986).
  A page that asks for the dark color scheme gets the engine's dark color.
- A web view stays unseen until its first page is there, so the area keeps the module's own color and never flashes white.
  F6 passes over a view that has no page yet.
- A module's own page that is made for dark mode sets a background or `color-scheme`; without either, its light text stands on white.

**Agent tools**

- A module can withdraw one permission request that still waits, without ending the call: `call.requestPermissionAsync(request, signal)` takes a signal for that request (#990, #674).
  Its card goes away, the decision is `Withdrawn`, and nothing is kept, also when an answer comes later.
  When the call has already returned, the next call on the same resource runs at once.

**Saved variables on Windows**

- A saved variable can no longer be missing from a program's environment because another program deleted one during the read (#993, #985).
  Desktop reads the registry key until two reads in a row give the same variables, at most ten times.
- When the key keeps changing, programs start with the app's own variables, and the diagnostics say why.

## 0.0.65

An app needs no change.

A module needs no change.

**A faster first start on Windows**

- Desktop reads the person's saved environment variables straight from the Windows registry, in a few milliseconds, and no longer through Windows PowerShell (#983, #982).
  On a new Windows arm64 machine PowerShell answered the first read only after about 30 seconds, and on x64 after 3 to 4, and every program a module starts with the person's environment waited for it.
- The variables a program gets stay the same: the person's variables lie over the machine's, variables inside values are expanded, and `Path` is joined from both.
  They are still read again each time, so a program started after a change gets the new values.
- When the registry can't be read, programs start with the app's own variables, and the diagnostics say why.

## 0.0.64

An app needs no change.

A module must act on one point:
- A module whose tests implement the whole `IRuntimePartContext` themselves adds `trash` to that double.
  `FakeRuntimePartContext` has it already (#969).

**The system's trash**

- A module can move its own files to the system's trash, where the person can take them back (#969).
  A runtime part's context has `trash.moveAsync(folder, name)`, for one file, folder or link in the module's data folder or work folder.
- Nothing is deleted for good instead: when the system doesn't take an item, the item stays and the call fails with the reason.
  On Windows, an item moves only when the drive's Recycle Bin will keep it, since Windows would otherwise delete it for good without an error.
  Windows can't check and move in one step, so a module moves only what nothing writes to any more; [RUNTIME.md](documents/RUNTIME.md#the-systems-trash) says what stays of that risk.

**Packaging and CI**

- `@noldova/desktop.build`'s Debian package smoke uses the package indexes the machine already has, and refreshes them only when they don't resolve the install or a download fails (#971).
  A refresh that runs out of time is now really ended, so it no longer holds the lock against the next attempt.
- The module range job builds and tests with one copy of each Noldova Desktop package (#977, #974).
  An npm workspace that pins an older version used to keep a copy of its own, so the job could pass without testing the newest version, or fail for the two copies' types.
  A module gets this by moving its `uses:` of `module-range.yml` to this version.

## 0.0.63

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.103 with this version: `@noldova/desktop.window` peers on the kit at 0.0.103 or later, below 0.1.0 (#968).

A module needs no change.

**Tabs**

- The dot of a busy tab in the list of all tabs no longer makes the window draw for every frame of the screen while the list is open (#970, #963).
  It uses the kit's pulse, which moves at most 20 times a second, together with the tabs' own dots.

## 0.0.62

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.101 with this version: `@noldova/desktop.window` peers on the kit at 0.0.101 or later, below 0.1.0 (#950).

A module needs no change.

**Web views**

- An agent can take a web view again while its page waits for its next page's answer, as up to 0.0.59 (#957, #956).
  Since 0.0.60 the take failed there as `Unavailable` after 2 seconds, and the next page came 2 seconds late with no `alert()` or `confirm()`.
  The agent still can't print there: its input calls are refused as `Unavailable` until the engine confirms the page's print rule.
- An agent that lets go of such a page no longer costs the person's next page its dialogs (#957, #956).

## 0.0.61

An app and a module need no change.

**Agent tools**

- The stop key is now Ctrl+Shift+Period on every system, ⌃⇧. on macOS (#952, #951).
  It was Mod+Shift+Period, which on macOS is the key that shows hidden files, so pressing it in Finder stopped every agent instead.
  A person's own key for "Stop agents" stays as it is.
- When the key stops agents while the app isn't in front, a notification says so and how to resume (#952, #951).
  A press while agents are already stopped shows it again.
- The log has a line for each stop, with where it came from: the stop key, the tray or a command in the app (#952, #951).

## 0.0.60

An app must act on one point:
- An app moves Angular to 22.3.4 and `@noldova/ui.components.angular` to 0.0.95 with this version: `@noldova/desktop.window` peers on Angular 22.3.4 and the kit at 0.0.95 or later, below 0.1.0 (#946).

A module needs no change.

**Web views**

- The host decides which page of a web view may open the print dialog (#912).
  In a person's tab, the page and frames of its own site open it as in a browser, and a frame of another site only after a press in that frame.
  In a tab an agent controls, every print is refused.
  A refused print returns at once, and the window part and the runtime part get `RequestRefused` with `print` and the frame's origin, so a module can tell its agent.

**Modules**

- A module that stops, such as when its switch turns it off, leaves no request open (#940, #877).
  A method call or command run whose handler ignores its signal is answered at once as `Unavailable`, not at its deadline, and a command run now also sees its signal abort when its module stops.
  `MethodRegistry` and `CommandRegistry` have `onWithdrawn(name, listener)`, called once when that method or command is removed.

**Runtime**

- A runtime launch that lost the race to another client no longer takes over the data folder after Quit, which could make Quit take about 20 seconds longer (#923).

**Documents**

- On macOS, a document opens from a drive that stores no permissions, such as exFAT or FAT32 (#939, #840).
  There every file looks executable, so on such a drive the file's first bytes decide instead: scripts and Windows, ELF and Mach-O programs are still refused.

## 0.0.59

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.94 or later, below 0.1.0, with this version: `@noldova/desktop.window` peers on the kit at `>=0.0.94 <0.1.0` (#931, #935).

A module needs no change.
A test double that implements `IWindowPartContext` of `@noldova/desktop.window` itself now needs `markNote`, or it no longer compiles (#850).
`FakeWindowPartContext` of `@noldova/desktop.window/testing` already has it.

**Tabs**

- A module can show a blue dot on one of its own tabs for something that can wait for the person, with `markNote` of its window part's context (#850).
  It gives the text that says why, such as "for you, no rush", which the tab's accessible name ends with, and gets back a function that takes the note away.
  The dot is still, or pulses while the tab is also marked working; the waiting look comes before it.
  Desktop keeps no note across a restart, so the part sets it again when it activates.
- The list of all tabs shows each tab's green, yellow or blue dot and says its state (#850).

**Web views**

- A view that is asked for two addresses shortly after each other ends on the one it was asked for last (#909).
  The earlier one then loads nothing and answers `Started`.
- On a slow computer, a module's filter is told the right page for a new page's first requests (#892).
  They wait until the engine reports the page, no longer for 250 ms at most.
  [WEB-VIEWS.md](documents/WEB-VIEWS.md) describes the two limits that stay, after which the filter is told no page.
- When a load ends as a download or without a new page, the page that stays gets its own privacy settings back at once (#892).
- A web view session of an app's own can tell the listener of `onRequestEnded` whether the request was given up, with an optional third argument; one that leaves it out works as before (#892).

**Runtime**

- When the runtime ends before a slow start is over, the launcher gives the real reason, such as an update in progress, instead of saying that the runtime did not start in time (#549).

**Packaging**

- This repository ships and packages with the fixed version of semver (#925).
  It is an override under `electron-updater` and `app-builder-lib` in its own `package.json`, so an app that uses `@noldova/desktop.electron` or packages with `@noldova/desktop.build` needs the same in its own.

## 0.0.58

An app or module needs no change.

**Databases**

- Once a database is closed, its folder can be removed at once (#924).
  In 0.0.56 and 0.0.57, the background flush of a new database could still make its `-wal` and `-shm` files there after the close, so removing the folder failed now and then.
  On a drive that takes longer than 5 seconds for that flush, the close goes on without it; only then can the files still be in use for a moment.
- A new database whose creation fails, or that closes right after it opens, is flushed to the drive when it closes (#889).
- A module's migration can no longer keep a new database from being flushed (#890).

**Modules**

- A window part can cancel a request it sent to the runtime: `requestAsync` takes an optional `AbortSignal` as its third argument (#904).
  The request then rejects at once with a `RuntimeRequestException` whose `code` is `Cancelled`, and the handler's own signal aborts.

**Packaging**

- This repository packages with the fixed versions of tar and minimatch (#805).
  They are overrides in its own `package.json`, so an app that packages with `@noldova/desktop.build` needs the same two in its own.

## 0.0.57

This version also replaces 0.0.56, whose `@noldova/desktop.runtime` the registry hadn't made available when this version was prepared.
An app that skipped 0.0.56 reads its notes below as well.

An app or module that doesn't use the new `script` needs no change.

**Databases**

- On macOS, the first start after an update with a large database no longer waits for the check of its backup (#907).
  The check runs in the background after the start, and the app tells the person if it finds damage.
  The last checked backup stays until a newer one has passed its own check.

**Web views**

- A module can give a profile of its [web views](documents/WEB-VIEWS.md) a script that runs before a page's own scripts, in the page, its frames of any site and the workers these start (#869).
  The module passes it as `script` in `WebViewPrivacy`, and declares it with `"script": true` beside `settings` in its `webViews.json`.
  It stays off the sites in `exemptSites`.
  WEB-VIEWS.md lists the few places where the engine starts a page's script first.
- While a page loads, the page that is still shown keeps its own privacy settings, also when the load ends without a new page (#899).

## 0.0.56

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.92 or later, below 0.1.0, with this version: `@noldova/desktop.window` peers on the kit at `>=0.0.92 <0.1.0` (#847, #863, #876, #888, #896).

A module with web views checks one point:
- When `setAllowedOriginsAsync` gets a list it can't read, the view's earlier list is now cleared too, and the call rejects with `NotAllowed` (#794).
  Before, the earlier list stayed, so a site the module had removed could stay open to the view.
  Wait for the call to succeed before you navigate the view.

Other modules need no change.
Code that implements the web view interfaces of `@noldova/desktop.electron` itself, such as a test double, needs these changes to compile:
- `IWebViewSession` has the new member `locateFolder` (#753), and its `onBeforeRequest` callback now gets an `IWebViewRequestAnswer` (#868).
- `IWebViewContents` has the new member `executeJavaScriptInFrame`, and the permission handler gets an `IWebViewPermissionRequest` (#745, #838).

**Databases**

- On macOS, the copy of a module's database before a migration is now a clone where the disk allows it, as on APFS (#859).
  It takes no time and no free space, so only the check of the copy is left of that wait.
- The check of that copy no longer has a time limit, and the startup card names what runs and shows the elapsed time (#807).
- A backup of a database no longer runs forever while another program saves to it or locks it (#872).
- A new database is written to disk through SQLite, so the runtime keeps SQLite's lock on it and another program can't delete the log it writes to (#865).

**Web views**

- A module can filter the requests its [web views](documents/WEB-VIEWS.md) make, and add styles and a script to their pages (#747).
  The filter can also cut query parameters from an address, and from a page's own address with `"pages": true` (#868).
- A module can set the privacy of its web views with `setPrivacyAsync`: other sites' cookies, the referrer, link pings and Global Privacy Control, with exempt sites (#754, #862).
  `clearSiteDataAsync` clears one site's data.
- A page can go full screen on the person's own press, such as from a video's button (#745, #802, #838).
  Esc ends it, and the window goes back to its size and place.
  The module gets a `FullScreen` event, and can end it with `leaveFullScreenAsync`.
  When the host refuses or takes back a full screen, the page is hidden at once, and shortcuts, close and quit no longer wait for it (#894).
- A module can let one view open any public page, by passing `true` as the third argument of `setAllowedOriginsAsync` (#794).
  In such a view, `LinkPressed` tells the module which link the person pressed (#882).
- A web view can come back after a restart with its history, scroll position and form text: pass `openAsync` a `sessionKey`, and pass `{ isOpening: true }` to the `navigateAsync` that opens the view's own saved address (#753).
- The window part gets a `ContextMenu` event when the person asks for the menu in a web view, with what is under it and the actions the host offers, such as edits, spelling suggestions and media controls (#760).
- A web view checks spelling with the person's spelling settings, as the window does (#760).
  On Windows and Linux, spell checking now stays off once the person turns it off (#822).
- A download is complete as soon as it shows under its own name, also on a drive without hard links, such as one in exFAT (#825).
  When the file can't be put in place, it's kept in the download's own folder, and the reason says where.
- A tab that moves to another group keeps its page's scroll position, also when the page loads before the tab has a size (#57).
- A web view whose page crashed no longer reports an icon after the crash (#823).

**Window and runtime**

- A document's tab can have a `tooltip` of its own, which also shows when the title isn't cut (#845).
- The runtime's process always ends after its stop, at most 3 seconds later, and its errors file names what was still open (#797).
- On Windows, the app's log no longer says now and then that the launcher couldn't read the runtime's start progress while the runtime was removing that file (#801).
- The tray menu starts with what waits for the person, at most five rows, and counts the running work in one row, such as "24 commands running" (#829).
  A module reports what waits with `reportWaiting`, and names the kind of its work with the second argument of `beginWork`; work without a kind counts as a task.
  On GNOME with Wayland, a click in the menu now brings the window forward; the window can come back in another place.
- The Message text size setting says that it sets messages and the other text a person reads and writes (#874).

## 0.0.55

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.85 or later, below 0.1.0, with this version: `@noldova/desktop.window` peers on the kit at `>=0.0.85 <0.1.0` (#743, #799).

A module needs no change.
Code that implements `IWebViewSession` of `@noldova/desktop.electron` itself now gets the download, an `IWebViewDownloadItem`, instead of its address in the `will-download` listener (#766).
A test double that implements `IWindowWebViews` of `@noldova/desktop.window` itself now needs `onDownload`, `downloadsAsync`, `pauseDownloadAsync`, `resumeDownloadAsync`, `cancelDownloadAsync`, `openDownloadAsync` and `showDownloadAsync`, or it no longer compiles (#766, #791).
`FakeWindowWebViews` of `@noldova/desktop.window/testing` already has them.

- What a window stores in `localStorage` is now always saved (#796).
  In about 1 of 100 starts on macOS, and sometimes on Linux, nothing stored during that run was kept, and no error said so.
  When a window's stored data is lost or can't be read, the app's log now says so.
- A migration always makes its own verified backup of the database, also right after an update (#793).
  0.0.54 could reuse the update's copy, which could miss data written to the database in between.
  So the start after an update that migrates a large database takes longer again, for one more copy and check of it.
  For a 25 GB database that took 43 seconds on a Linux test machine, and 38.5 minutes in a single measurement on one busy Windows test machine; #807 tracks why.
  The launcher waits as long as the copy moves, and up to 15 minutes for its check; a longer check can show that the app could not start, and trying again later finds the data intact (#807).
  The migration still stops before any change when the disk has no room.
- When a module's migration keeps failing, the copy of its database from before the upgrade is now kept until the module starts again (#816).
  A second failed start could remove that copy, the only one the old version can open, when an earlier migration of the same upgrade had already succeeded.
  The copies of a module that is off or no longer installed are kept the same way.
- A module's [web views](documents/WEB-VIEWS.md#downloads) can save the files their pages download (#766, #791).
  `openAsync` takes `downloads`: `Ask` asks the person where to save each file, and `ToDownloads` saves it in their downloads folder without replacing a file.
  The module can follow, pause, resume, cancel, open and show each download.
  Without the option, every download is still refused.
- A closed view or document no longer stays in memory after its part stopped listening (#789).
- A web view reports an icon result for every new document, also when it has no icon or the same one (#783).
  A tab that shows a saved icon can now tell when the new page has none.
- `webViews.json` can declare `watchedKeys`, which the build refused before (#775).
- `tar`, which `electron-builder` brings in, moves to 7.5.24 here, which fixes a high-severity security problem (#806).
  An app holds its own version in its lockfile, so move it there too, for example with `npm update tar`.

## 0.0.54

Existing apps and modules can upgrade without changing their code.

- A start after an update that migrates a large database is faster and no longer ends at the launcher's 60-second limit while it still moves (#720).
  When the database hasn't changed since the update's backup, the migration keeps that backup instead of copying and checking the database again.
  The launcher waits while a backup copies or migrations finish one after another, and up to 15 minutes for a single step that can't report its progress.
  [RUNTIME.md](documents/RUNTIME.md#state) describes it.
- When the disk has no room to back up or migrate a module's database, the failed module now says how much space to free and on which drive, and nothing is lost (#720, #774).
  Before each backup, Desktop checks the free space and copies nothing when there isn't enough.
  A migration that fills the disk is rolled back, and the next start runs it again.
  Code that opens a database now gets `BackupSpaceException` before a backup without room, and `MigrationSpaceException` instead of `MigrationException` when a migration fills the disk.
- An app can hide any of Desktop's own [menu groups](documents/WINDOW.md#menu-groups) with `desktop.product.hiddenMenuGroups` in its root `package.json` (#767).
  A command that only hidden groups run also loses its default keys and its row in the command list, but a key the person sets still runs it.
- A module can place its group next to another group of the same menu with `after` or `before` in `menus.json` (#767).
- The package smoke check no longer fails when the runtime removes its discovery file while the check reads it (#772).
- `cross-spawn`, which `electron-builder` brings in, moves to 7.1.2 here, which fixes one critical and two high-severity security problems on Windows (#777).
  An app holds its own version in its lockfile, so move it there too, for example with `npm update cross-spawn`.

## 0.0.53

- A runtime part can call [`context.tools.isSessionActive(id)`](documents/TOOLS.md#events) before acting on a delayed selection, even if another part opened the session (#749).
  Unknown and ended sessions return false, including inside an end listener.
  A part can still see live sessions during deactivation until Desktop disposes of its context.
  The check grants no access and does not reserve the session.
  Custom implementations of `IToolsContext` must provide this method.
- When tabs sit in the window title bar, the new-tab button and other tab row commands now accept clicks on macOS (#750).
  You can still drag the window by the empty space in the row.
- A [web view](documents/WEB-VIEWS.md) can recover a tab’s icon when a navigation cancels the previous icon request and Chromium sends no new report (#752).
  When loading stops, Desktop reads the new page’s icon links once and applies the same checks as for icons reported by Chromium.

## 0.0.52

Existing apps and modules can upgrade without changing their code.

- A module can set `requiresPerson` on a [permission request](documents/PERMISSIONS.md) to ask the person directly, even when the app would normally answer automatically (#731).
  Before sending the request, check that `context.permissions.supportsPersonOnly` is true and refuse the action if the property is absent or false.
  An answerer that opts in must show the request to the person and deny it if it cannot obtain an answer.
  Desktop skips remembered approvals and denials and never saves this decision.
  Modules can also give the `AllowOnce` option a custom label.
- A [web view](documents/WEB-VIEWS.md) can show a tab icon served by a separate host without granting permission to navigate there (#738).
  For an icon on another origin, every resolved address must be public and the connection must be direct.
  Custom sessions that omit `readPinnedIconAsync` skip these icons.
  An allowed local page can still use an icon from its own origin.
  Desktop fetches icons without credentials or redirects and preserves the proportions of SVG and raster images.

## 0.0.51

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.79 or later, below 0.1.0, with this version: `@noldova/desktop.window` peers on the kit at `>=0.0.79 <0.1.0` (#724).
  Angular's packages stay at 22.3.3.

Nothing else needs a module or app to act: the packages' API doesn't change.

- The reusable "Module range" workflow chooses only a Noldova Desktop version that every Desktop package the run reads has published: `desktop.build`, the Desktop packages the module's installed folders name, and their Desktop dependencies and peers at that version (#727, #730).
  A run that starts while a release is still publishing now stays on the version before it, with a notice naming the packages that haven't published the newer one, instead of failing when it reads a package at a version that isn't there yet.
  The check runs on the version the module's range picks, so a complete release outside the range can't leave an incomplete one inside it chosen, and a new Desktop dependency that npm has no package for yet counts as unpublished.
  The workflow installs the module's dependencies before it chooses the version, and a module gets this by moving its `uses:` of `module-range.yml` to this version.

## 0.0.50

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.78 or later, below 0.1.0, with this version: `@noldova/desktop.window` peers on the kit at `>=0.0.78 <0.1.0` (#705).
  Angular's packages stay at 22.3.3.

Nothing else needs a module or app to act: the other changes to the packages' API are additive.

- A process start checks its signal, and whether its module is stopping or an update is being prepared, again right before it spawns, after it has located the program, so a start cancelled or refused during that lookup spawns nothing instead of spawning and then stopping (#722).
  `ProcessRequest` takes an optional last argument, `expectedFolder`, an absolute path compared exactly with what `fs.realpathSync.native` gives for the working folder right before the spawn: a mismatch throws the new `WorkingFolderChangedException`, a folder that can no longer be resolved throws `ProcessStartFailedException`, and a match spawns the program in that real folder.
  Pseudo-terminal starts are unchanged.

## 0.0.49

Only a class of a module's own that extends `MigratedDatabase` and calls `migrateAsync` needs to act: that protected method takes a last argument, `made`, the list it adds the backup it makes to, such as a new empty array; the other changes to the packages' API are additive.

- Each database owner, Desktop itself or a module, keeps only its last update backup and its last migration backup, counted apart, instead of 3 of each (#716).
  The runtime removes the older ones only once it has started, its modules activated and its discovery published, and a start that fails removes nothing; `DatabaseBackup`, `MigratedDatabase` and `UpdateBackup` no longer remove any when they make one.
  It does this for every owner with a backup in the backups folder, read from the file names, so a module that is off, failed to start or is no longer installed keeps one of each kind too.
  `DatabaseBackup` writes `<backup>-record` with the published file's file system id, size and modification and change times, and only a backup that still matches its record counts: for each kind, the backup this start made stays, even for a module that then failed to start, or else the newest one that matches, and newer ones without a matching record stay too.
  Backups dated after the start, by a clock set wrong, stay; a backup in use, such as one locked on Windows, keeps every file and goes at a later start; side files whose backup is gone go then too.
  `ModuleHost.backups` lists the backups the modules' databases made at this start, and `ModuleDatabase.openAsync` takes an optional last argument, `made`, that gets the one it makes.
  `DatabaseBackup.createAsync`'s `series` now keeps only the new backup of its series.

## 0.0.48

Only a module whose tests build their own `IWebViewContents` needs to act: that interface, which the Electron package implements over Electron's web contents, takes `isEditableFocusedAsync` and a `blur` event; the other changes to the packages' API are additive.

- A module's `webViews.json` can name keys its pane watches in its views without taking them from the page, in a sixth optional field, `watchedKeys`, such as `[{ "name": "pan", "keys": ["Space"] }]` (#709).
  `WebViewWatchedKey` takes one to four of `Space` and the function keys, with no modifier, and refuses a key the operating system or Desktop holds; a declaration takes at most four, each named once across the file, none sharing a key with `keys` or `loadingKeys`, and `findWatchedKey` finds the one for a press.
  The window part hears `WebViewEventKind.WatchedKey` with the name and `isDown`: down on the first key-down in any frame of the view, nothing on repeats, and up on key-up, while the page still gets the key.
  A press made while the focused frame has a text field in focus, a password field included, sends nothing, so a watched Space never tells when a space is typed.
  A held key is released when the view blurs, its page crashes or starts a new document, or the page is detached or unbound.

## 0.0.47

Nothing needs a module or app to act: the packages' API doesn't change.

- When the window's page is first idle after it starts, it loads every font face the page declares that hasn't loaded yet, then, at its next idle, lays out one hidden line of emoji, Japanese, Greek and Arabic text off screen and removes it, so the system loads its fallback fonts then (#703).
  The first long document after launch no longer lays its text out again when a face such as the mono or italic arrives, and no longer loads the system's fallback fonts in its own first layout: on Windows, a document of 10,000 messages full of such text spent 32 to 45 ms in layout as it opened instead of 82 to 113 ms.
  Closing the window cancels whichever idle wait is pending, and a key press, pointer press or wheel turn before the line's wait cancels the line.

## 0.0.46

Nothing needs a module or app to act: the one change to the packages' API is additive.

- A module can hand a program it starts a secret, such as an API key, on file descriptor 3 on macOS and Linux, so the secret is never in the environment or the arguments that the program's own commands and servers inherit (#695).
  `SecretInput` takes the value, refusing an empty one, a line break and a null character, and shows `[secret input]` to JSON and to Node.js's inspection; `ProcessRequest` takes it as an optional last argument, `secretInput`, and a request made without it starts as before.
  The runtime writes the value and a line break to the program's fourth pipe once the program has started, and ends the pipe; the program must read it to its end and close it before it starts a program of its own.
  An input starts one program only: a second start with it throws `SecretInputSpentException`, and on Windows a start with one throws `SecretInputRefusedException` before anything starts.
  An aborted start, or one whose module or runtime began to stop, ends the pipe unwritten; when the write can't start, the runtime ends the pipe, stops the program with the stop every program gets, and only then fails the start with `ProcessStartFailedException`.
  The process record, the published list of running programs and the runtime log never hold the secret.

## 0.0.45

Nothing needs a module or app to act: the packages' API doesn't change.

- A program that ends while the event loop is busy, or whose exit node-pty reports only once its output closes, keeps the exit code node-pty reports: the runtime waits one more turn of the event loop after the report window, then closes the output and waits again, and ends the program without a code only when the closed output brings no report either (#687).
- `DatePattern` makes its month and weekday name formatters once instead of on every call, and the names still follow the time zone in force when it formats (#691).
- The window's bridge resolves a runtime answer that is a plain JSON object without a failure with its payload as it came, without copying it; an answer it can't check that way is copied and checked as before (#693).

## 0.0.44

Apps and modules must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.74 or later, below 0.1.0, with this version: `@noldova/desktop.window` peers on the kit at `>=0.0.74 <0.1.0`, the first version with the tab's work dot (#679, #683).
  Angular's packages stay at 22.3.3.

Nothing else needs a module or app to act: the one other change to the packages' API is additive.

- A document can ask for the kit tab's work dot with `showsWorkDot` in its `IDocumentContributionOptions`, which `DocumentContribution.showsWorkDot` reads back: its tabs show a 0.5rem dot before the title in place of the spinner and the waiting hand, pulsing in the ok colour while `markWorking` marks the tab and still in the warning colour while `markWaiting` does (#683).
  Every other document and every view keeps the spinner and the hand, and the tab's accessible name, with its "waiting for your answer", and its busy mark stay as they are.

## 0.0.43

Apps and modules must act on one point:
- An app moves its own Angular packages, `@angular/cdk`, `@angular/common`, `@angular/compiler`, `@angular/compiler-cli`, `@angular/core`, `@angular/forms` and `@angular/platform-browser`, to exactly 22.3.3, and `@noldova/ui.components.angular` to 0.0.71 or later, below 0.1.0, with this version: `@noldova/desktop.window` takes `@angular/common`, `@angular/core` and `@angular/platform-browser` at exactly 22.3.3 and the kit from 0.0.71, which names Angular 22.3.3 exactly; a module's window package that names Angular's packages as peers moves them to 22.3.3 too (#671).
  `@noldova/desktop.window` still peers on `@angular/cdk` at `>=22.3.2 <22.4.0`.

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A web view's relayed calls and the new windows its links open are answered while its page still loads, so a module's tool call on a loading page, such as Browser's, no longer waits for the load to end (#667).
  `@noldova/desktop.electron`'s `IWebViewContents` gains `executeJavaScriptInMainFrame(code)` and `executeJavaScriptInNamedWorld(worldName, code)`.

## 0.0.42

Nothing needs a module or app to act: the packages' API doesn't change.

- A tab held in sight while the next tab's content loads, and a tab hidden behind another, is `aria-hidden` as well as inert, so neither assistive technology nor a test's role query reaches its fields (#664).
- A web view's page that is already at an address when it binds reports its `State` then, so a module's pane for a restored page shows it (#656).
- On Windows, the package smoke's held uninstall waits out a brief hold on the program from outside, such as a scan of the just-installed file: it tries again every second for up to 30 s, then fails with the last refusal and names the programs that hold the file (#650).

## 0.0.41

Nothing needs a module or app to act: the one change to the packages' API is additive.

- A runtime part can keep the computer from idle sleep with `IRuntimePartContext.keepAwake(reason)`, which returns a `WorkItem` to dispose when the work ends (#655).
  Noldova Desktop holds one power save blocker while any ask is open and ends it with the runtime; closing the lid still sleeps, and the asks never hold up a quit or a stop.
- A tab chosen for the first time keeps the tab left in sight, its web view included, until its own content renders, so a document group no longer shows a frame with neither tab between them (#643).
- On Windows, a program whose exit Node reports a few milliseconds before Windows does no longer keeps its record until its part stops: the runtime waits for Windows to report the exit before it reads the program's job (#638).

## 0.0.40

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.70 or later, below 0.1.0, with this version: `@noldova/desktop.window` takes the kit from 0.0.70 and peers on it at `>=0.0.70 <0.1.0` (#614).

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A Number setting may offer Unlimited: its type takes `"unlimited": true` and accepts `null`, which means Unlimited, and Settings draws an Unlimited checkbox after its field or slider (#631).
  A stored `null` reads as `null` only for such a setting; every other setting reads a stored `null` as before.
- `IPermissionRequest` gains the optional `isSessionOwned`: `true` when the request's resource is one the session opened itself, acting inside the folder the app bound to the session (#629).
  It says only where the resource is, never lowers the risk or changes the options, and Noldova Desktop's own card and policy don't use it.
- A view instance its part closes with `IWindowPartContext.closeView` keeps its tab's place, so an `openView` of it without `tabGroup` opens it there again, in its group or dock, while the part's activation lasts (#630).
  `closeView` takes the new `IViewCloseOptions`: a close for good, such as after a terminal's process exits, passes `keepPlace: false` and keeps no place; a close the person makes keeps none either.
- A person's click or key in a frame of another site now counts as their recent input, so that frame's new-window requests carry `hadRecentInput` and `fromPress` as one in the page's own frame does (#617, #621).
  A touch there still doesn't, since Electron raises no event for it.
- A view raises at most one `RequestRefused` a second for the same request and origin, and refuses the rest without the event (#620).
- On Windows, a program that exited cleanly no longer counts as a process its own job still holds, which kept its record until its part stopped; its record now goes when it exits (#625).
- An Escape right after a band control's menu closes leaves the band, rather than staying in it until the window redraws (#632).
- The end-to-end specs run on a Windows machine where the app runs as administrator: they seed the elevated instance's folder and expect "Administrator: " in a title only there; the packages are unchanged (#624).

## 0.0.39

An app must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.68 or later, below 0.1.0, with this version: `@noldova/desktop.window` takes the kit from 0.0.68 and peers on it at `>=0.0.68 <0.1.0` (#591, #606).

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A program the runtime starts no longer waits for the disk to record it, or to drop its record when it exits, which on Linux was most of a short program's cost (#608).
  The record still outlives a crash of the runtime, and a crash of the system drops it at the next start, as before; `MigratedDatabase.runUnflushed` runs one statement that way.

## 0.0.38

No module or app must act: the packages' API is unchanged.

- On Windows, once a program the runtime stops has exited, what it started gets the rest of the same grace to end on its own, and only what still runs then is ended by force; before, it was ended by force as soon as the program exited (#596, #600).
  A program that hasn't exited by the end of its grace leaves no time over, so what it started is ended at once, as before, and the stop's limit is unchanged.
- An Escape that comes right after another one closed a menu gives the focus back to the field in the page that opened the menu, rather than leaving it on the menu bar item (#597).

## 0.0.37

Apps and modules must act on four points:
- An app moves `@noldova/ui.components.angular` to 0.0.62 or later, below 0.1.0, with this version: `@noldova/desktop.window` takes the kit from 0.0.62 and peers on it at `>=0.0.62 <0.1.0` (#570, #587).
- A class of an app's or module's own that implements `IMainProcessEnvironment`, such as a test fake, adds `isElevated()`, or it no longer compiles (#550).
- A class of an app's or module's own that implements `IWindowPartContext`, such as a test fake, adds `isElevated`, or it no longer compiles; `FakeWindowPartContext` has it (#550).
- A class of an app's or module's own that implements `IWindowContents`, such as a test fake, adds `isDestroyed()`, as Electron's `WebContents` has it, or it no longer compiles (#582).

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- An app's `desktop.product` takes an optional `layout` that sets where its modules' views open in a new layout (#589).
  `views` gives a view, by its name, a place, `side` (`left`, `right` or `bottom`), `group` and `order`, each optional; each field the app gives takes the place of what the view's module asks for, and each it leaves out keeps the module's.
  `collapsedDocks` names the docks that start collapsed to their strips of tab icons.
  A new layout and Reset the layout open it, and a layout the person saved keeps what they saved; an app that names no `layout` gets the default layout as before, and a view name no module registers changes nothing.
  The build refuses a `layout` it can't use, naming its field, and writes it into `_build/generated/product.ts` as `productLayout`; `IWindowInputs.layout`, with `IProductLayout` and `IProductViewPlace` from `@noldova/desktop.window/build`, takes it to the window.
- On Windows, an app started with "Run as administrator" opens its own window beside the person's running instance, rather than handing its launch to that instance, which isn't elevated (#550).
  The elevated instance keeps its own data directory, the person's with `-elevated` added, and its own Electron profile, so it takes its own single-instance lock, and its window row says "Administrator".
  Its runtime starts with `--settings-from <the person's data directory>` and, when its own data directory is new, copies the person's settings and nothing else: no layout, window states, keys, permissions, secrets or module databases.
  With User Account Control off, or as the built-in Administrator, the app runs as the person's own instance, as before.
  `WindowsElevation` in `@noldova/desktop.runtime` reads whether the process runs elevated; `LaunchSettings.settingsSource`, `withSettingsFrom(source)` and `RuntimeOptions.settingsSource` carry the source, and `MainProcessSettings` and `IWindowPartContext` carry `isElevated`.
- A window closed while its page still loads no longer logs a page that didn't load (#582).
- A quit that ends the terminal host, with `desktop.keepTerminalsOnQuit` off, no longer fails a call still waiting on it, such as a lasting pseudo-terminal's stop; a module that stopped one from its exit without awaiting the stop could end the runtime on the unhandled rejection (#584).
  After the host was asked to end, such a stop finds the terminal already ended, and any other call answers nothing; a connection that closes at any other time fails its calls as before.
- On Windows, the hint that the app keeps running behind its tray icon, and the refused stop key's notice, are taken out of the notification center when the app quits, also once Windows has moved them there from the screen (#585).

## 0.0.36

Apps and modules must act on three points:
- An app installs `@noldova/context.processes` 0.0.20 or later, below 0.1.0, beside `@noldova/desktop.runtime`, which now peers on it at `>=0.0.20 <0.1.0` (#574).
- An app moves its `@noldova/context.*` packages to 0.0.20 or later, below 0.1.0, with this version: every package peers on the ones it uses at `>=0.0.20 <0.1.0` (#574).
- An app's or module's own class that implements `IRuntimeLauncher`, such as a test fake, adds `endUnstoppedAsync()`, or it no longer compiles (#574).

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A runtime that hung in a reply or a command no longer outlives the app (#574).
  As the app quits, after a stop the runtime accepted, or one that failed for a reason other than work in progress or a lost connection, the main process waits up to the stop timeout for it to give up the data directory, then ends it with every process it started; a runtime kept for another client, or whose work the person chose to keep, is left running.
  It ends only the runtime it asked to stop, so a runtime another client starts during the wait, such as the command line or an update, keeps running.
  A start that finds a runtime holding the directory but not answering within the 60-second launch limit ends it the same way and starts a runtime, rather than failing until the process is ended by hand.
  A runtime is ended only while it is the process the discovery file names, started no later than the file was written and running the executable the file names; on Linux, one whose program a package update replaced still counts.
- `RuntimeLauncher.endUnstoppedAsync()` and `IRuntimeLauncher.endUnstoppedAsync()` do that quit's wait and end, and `PosixProcessApi.readProcessPath(processId)` reads a macOS process's program path (#574).
- On Windows, a runtime started from Git Bash, which passes `SystemRoot` as `SYSTEMROOT`, finds Windows PowerShell and the system folders again, rather than logging "SystemRoot is not set" on every program start (#574).

## 0.0.35

Apps and modules must act on one point:
- `IWindowContents` gains `executeJavaScript(code)`, as Electron's `WebContents` has it, so a class of an app's or module's own that implements it, such as a test fake, adds it, or it no longer compiles (#560).

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- An app whose product turns on `windowOpacity` offers Window opacity, `desktop.windowOpacity`, on the Appearance page's Theme group: a device setting from 0 to 100 in steps of 5, drawn as a slider, 100 by default; other apps offer none (#541).
  Below 100, where the system can draw it, every window of the app is translucent and Desktop draws its own surfaces at that opacity over the system's material, one layer each, from the first frame; text keeps its full color, the cover over a hidden view an agent controls stays opaque, and under forced colors the window stays opaque whatever the setting or a part asks.
  The page's root carries `nol-window-faded`, `--nol-window-opacity` and `--nol-window-faded`, and the title bar color reported for the system's caption buttons carries the row's alpha.
- On the first start after the window's page moved from `file://` to `desktop-window://app` in 0.0.28, each window's page gets back, once and before any of its scripts reads it, every `localStorage` key it kept under `file://` and lacks now, so an app's saved data, such as its lists of recent folders, returns; a key the page already has keeps its value (#560).

## 0.0.34

Apps and modules must act on three points:
- An app moves `@noldova/ui.components.angular` to 0.0.58 or later, below 0.1.0, with this version: `@noldova/desktop.window` takes the kit from 0.0.58 and peers on it at `>=0.0.58 <0.1.0` (#538).
- A module's own class that implements `IModuleDatabase`, such as a test fake, adds `reclaimSpaceAsync()`, or it no longer compiles; `FakeModuleDatabase` has it (#539).
- An app moves its `@noldova/context.*` packages to 0.0.19 or later, below 0.1.0, with this version: every package peers on the ones it uses at `>=0.0.19 <0.1.0`, `@noldova/desktop.build` on collections, core, exceptions, json and text, the others on core, exceptions and json, and the electron and runtime packages on text too (#548).

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- Every runtime database, a module's and the shell's, opens with SQLite's `secure_delete` on, so a deleted row's bytes are zeroed, and in incremental `auto_vacuum` mode: a new file is created in it, and a file in another mode is converted once after its migrations, then checkpointed so the log keeps no copy; a conversion that fails, such as on a full disk, leaves the file in its old mode with a diagnostic, and the next open tries again (#539).
  `reclaimSpaceAsync()` on `MigratedDatabase` and `IModuleDatabase` gives the freed pages back to the disk and empties the log, and rejects with the new `DatabaseBusyException`, naming the file, when another connection holds it off.
- On Windows and Linux, Alt with a menu's access letter opens that menu with its first row, or its checked row, focused, from anywhere in the window, a control in a document's page and a module's web view included, once the page's own handlers left the key unhandled; a `&` before a letter in a place's title marks its access letter, and `&&` shows one `&` (#506).
- On macOS, a device setting, Hide from the Dock while no window is open (`desktop.hideDockWithoutWindows`, `ShellSettings.hideDock`), off by default and offered only while the menu bar icon is on, takes the app out of the Dock and the app switcher once its last window closes; opening a window shows it again (#523).
  `IDockHost` gains `hide()` and `show()`.
- A Number setting drawn as a slider is described by its row's description, like every other kind of control (#542).
- `@noldova/desktop.build` names each package build step as it starts, `Building`, `Packing` and `Installing`, and runs a package's install once more, 5 seconds later, after a timeout, a stalled read or a failed registry lookup (`ENOTFOUND` on `getaddrinfo`), which npm doesn't retry; a last attempt that runs out of time fails naming the step (#527, #529).
  The packaging workflow's install retries a failed registry lookup too.
- On Windows, an app's uninstaller tries 15 times over 30 seconds, rather than 3, for its program to be let go when only a sharing violation holds it and no process it can read runs from the install folder, as right after an install while the antivirus scans the new file (#503).
  `@noldova/desktop.build`'s package smoke fails an in-place uninstall that refuses with its output, the times it ran, what holds the program and each process that runs from the install folder, and `--passes <n>` repeats the other-user pass of `--running-app --other-user`, which creates its own local account only on GitHub's hosted runners.
- `@noldova/desktop.build`'s Debian package smoke runs `apt-get update` and `apt-get install` up to 3 times each, 15 seconds apart, when an attempt stalls past its two-minute limit or names a download it couldn't fetch, within 6 minutes for both from the start of the dependency check; any other failure ends at the first attempt, and a failure names the missing packages after each attempt's output (#551).

## 0.0.33

No module or app must act: every change to the packages' API is additive.

- A dependency or optional dependency in a module's `module.json` may name a range, `>=<lowest version> <first version refused>`, the form `noldovaDesktop` takes, as well as one exact version, so a module that others name can release without each of them releasing again first; the build's catalog and the runtime accept a version from the lowest up to, but not at, the first refused (#518).
  An earlier Noldova Desktop refuses a range there, so a module that names one needs this version or later.
- `desktop.product.icons` in an app's `package.json` names a folder, as before, or an installed package and the app's name in it, such as `{ "package": "@noldova/brand", "app": "<app>", "folder": "assets/icons" }`, so an app can drop its copies of the icons the package holds (#512).
  Before it builds, starts the development binary or packages, `@noldova/desktop.build` writes `_build/icons` from the package's icons and tray files for that app, then every file of the app's own `folder`, which is optional, so a file the app keeps wins; it fails naming the package, the app and the file when one is missing.
- On macOS, the main process turns macOS's window restoration off for every app, the development binary and packaged apps alike, so a start after a crash or a force quit no longer waits on macOS's alert asking to reopen the windows; Desktop restores its own windows as before (#515).
- The runtime writes windows' bounds and layouts on a worker thread with its own connection to the shell database, in order and flushed to disk as before, so a slow disk no longer holds the runtime's answers to the window (#428).
- Escape on a control of a view's toolbar band gives the focus back in one press, even while the control's tooltip shows: to where it was in the view before it entered the band, else to the view's first control outside the band, else to the view's tab; a control whose menu is open keeps Escape to close the menu (#495).
- Closing a tab with Ctrl+W, Close or Close all puts the focus in the page of the tab that becomes active, where it last was, or on the page's first control when the focus was in the closed tab's page; when the last tab closes, the focus moves to the placeholder's first focusable element, or, with no placeholder, to the region that now stands where the closed tab's region stood (#494).
- A Number setting in a module's `settings.json` may say `"display": "slider"`, and Settings then draws it as the kit's slider over the type's minimum and maximum, moved by its step and saving each new value; without the field a number stays a typed field (#524).
  `SettingType.number` takes an optional `isSlider`, which `SettingType.isSlider` gives back; the build and the protocol refuse any other display value, and a display on any other kind of setting.
  An earlier Noldova Desktop refuses `display`, so a module that sets it needs this version or later.

## 0.0.32

Apps and modules must act on one point:
- An app moves `@noldova/ui.components.angular` to 0.0.57 or later, below 0.1.0, with this version: `@noldova/desktop.window` takes the kit from 0.0.57 and peers on it at `>=0.0.57 <0.1.0` (#475).

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A tab group's accent edge with the content's reach rounds its top corners at the small radius, so its sides follow the rounded top a view draws and no longer stick out 1px past each corner; a corner whose side isn't drawn shows no part of a curve (#473).
- Ctrl+F6 and Ctrl+Shift+F6 bring the focus back to the element of a region that last had it, such as a list row in a document's page, rather than the region's first element, and a dock's sash is no longer a stop of its own (#486).
- A dock that has never held a group starts collapsed to its strip, so a view a module opens there without revealing it, such as on an app's first start, shows only its tab; a dock whose tabs were closed keeps the state the person left it in (#476).
  The saved layout's format moves to version 2: this version reads a layout saved before it and collapses its docks that hold no group once, and an earlier version can't read a layout this one saved.
- Collapsing a dock that holds the focus, with its key, from a part or because the window got too narrow, gives the focus back to where it was before it entered the dock, or to the active document, never to the dock's strip, so no strip tooltip shows (#489).
- `@noldova/desktop.build` tries a third-party tarball whose download runs past its 2-minute limit again, up to 4 attempts 15 seconds apart, like a dropped connection, and the packaging workflow's install runs `npm ci` again when npm reports a registry connection that went idle (#496).
- `@noldova/desktop.build`'s install leaves out the Angular tests' browser when `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD` is set to anything but empty, `0` or `false`, as Playwright's own installer does, and the packaging workflow sets it while it builds the app (#498).
- `NOLDOVA_DESKTOP_LOG_LEVEL=debug` in the environment an app starts with turns on startup timings, off by default: the main process, the runtime and the window's page log each startup step in milliseconds since their process started and since the step before; the shells, terminals and tools the app starts don't inherit the variable.
  The runtime's package exports `StartupTimeline`, and `RuntimeHost.startAsync` and `ModuleHost.activateAsync` take an optional timeline (#469).
- The runtime waits out the time left for a terminal host it started and reads its discovery once more before giving up, so a host that publishes right at the deadline, or on a slow machine, is still reached (#480).
- `npm start` on Linux no longer refuses to start when a system setting restricts user namespaces but an AppArmor profile lets the development binary enter one: it asks the binary itself before refusing, and refuses only when that fails too and `chrome-sandbox` isn't root setuid (#491).
- Preparing an app's development binary no longer fails while `desktop-tools status` is polled during `npm start` (EEXIST in the Electron framework on macOS, EEXIST, EPERM or EBUSY on Windows): `desktop-tools status` and `quit` never prepare it, and say that `npm start` does when it isn't prepared; removing the old binary retries for up to 10.5 s while another program still holds a file in it (#493).

## 0.0.31

Apps and modules must act on three points:
- An app moves `@noldova/ui.components.angular` to 0.0.56 or later, below 0.1.0, with this version: `@noldova/desktop.window` takes the kit from 0.0.56 and peers on it at `>=0.0.56 <0.1.0`; `@angular/cdk` and the other Angular packages stay as 0.0.30 set them (#460).
- A class of a module's own that implements `IWindowPartContext`, such as a test fake, adds the new members `maximizedDock` (#456), `isWindowTranslucent` and `requestTranslucentWindow` (#458), or it no longer compiles; a module that uses `FakeWindowPartContext` from `@noldova/desktop.window/testing` has them already.
- A module that declares `Mod+Shift+Quote` for a web view pane in `webViews.json` moves to another key, or the build refuses it: the shell holds it for `desktop.maximizeDock`, Ctrl+Shift+' on Windows and Linux and Cmd+Shift+' on macOS (#456).
  A command's default key on it is a collision the shell keeps, as with the shell's other keys.

Nothing else needs a module or app to act: every change to the packages' API other than those three is additive.

- `desktop.maximizeDock` has a default key, Mod+Shift+Quote, among the shell's keys, so it shows in the View menu and in search and an app can rebind it, and the View menu's docks group ends with Maximize or restore the dock.
- Esc restores a maximized dock when nothing inside the dock's tab group handled the key.
- A module's window part reads the maximized dock's side with `IWindowPartContext.maximizedDock`, a signal of the side or `null`, one of the members the second point above names, and compares it with its own dock.
- A window part can ask for a translucent window with `IWindowPartContext.requestTranslucentWindow()`, which returns its release, and reads `isWindowTranslucent`, true while a request holds and the system can draw it: Windows from build 22621 with acrylic, macOS with the window's vibrancy, and Linux in a Wayland session.
  Only the asking module's views are see-through, each painting its background from `--nol-view-surface` with its own alpha, and the shell keeps its look everywhere else.
- `@noldova/desktop.build`'s Windows package smoke retries removing its copy of the uninstaller for up to 10.5 s while something outside its processes, such as a scan, still holds the file, rather than failing at once; removing an earlier install's uninstaller or leftover folder now retries for the same 10.5 s rather than up to 105 s.

## 0.0.30

Apps and modules must act on two points:
- An app moves `@noldova/ui.components.angular` to 0.0.55 or later, below 0.1.0, and `@angular/cdk` to 22.3.2 or a later 22.3 patch, with this version: `@noldova/desktop.window` takes the kit from 0.0.55, which names `@angular/cdk` 22.3.2 exactly, and now peers on `@angular/cdk` at `>=22.3.2 <22.4.0` rather than at one exact version, so the kit's next patches fit it; the other Angular packages stay at 22.3.2 exactly (#441).
- A class of a module's own that implements `IWindowPartContext`, such as a test fake, adds the new members `documentGroupOf`, `showDocumentAccentEdge` and `provideMenuCount`, or it no longer compiles; a module that uses `FakeWindowPartContext` from `@noldova/desktop.window/testing` has them already.

Nothing else needs a module or app to act: every change to the packages' API other than those two is additive.

- A window part's `chooseFolderAsync` takes an optional `IFolderChoiceOptions`, `{ folder }`, the absolute folder the chooser starts in; the chooser starts there when it exists and is a folder, and where the system starts it otherwise.
  A folder that isn't absolute or holds a control character is refused with an `ArgumentException`.
- A window's page can read a file its runtime part shared with `fetch(context.fileAddressOf(grant))`, as well as show it in an `<img>`, so a module can stream a large file into its page in one read.
  The `desktop-file` scheme answers the window page's origin only, and the window page's content security policy allows connections to `desktop-file:` and nothing else; PERMISSIONS.md says what keeps other pages from a share.
- An app that names an install folder and starts on macOS from `/Applications/<app name>.app` no longer moves its running copy to the Trash before it relaunches from the folder, which made the relaunch fail and the app quit for good: the copy in the folder, once started, moves the old copy to the Trash, under the rule the home folder's copy already had, and a copy of the same version, a pre-release included, counts as not newer.
- A module's window part can read the group that holds one of its documents' instances with `IWindowPartContext.documentGroupOf(name, instance)`, a signal of the group's id or `null`, and show the accent edge on that instance's tab with `showDocumentAccentEdge(name, instance, sides, reach)`, as it can for its views with `viewGroupOf` and `showViewAccentEdge`.
- An app can give its own default for any of its modules' settings in its root `package.json`'s `desktop.settingDefaults`, by setting name; it takes the place of the module's default in that app, a value the person set still wins, and Settings shows it as the default.
  The build refuses a name no included module declares and a value that setting's type refuses.
  `ProductInfo` gains `settingDefaults` and `withAppDefault`.
- A tab-row or top-bar button whose command has a checked state draws the kit's pressed look while the command is checked, so a toggle such as broadcasting input shows whether it is on; a command without one stays a plain button.
- A menu row and a submenu can show a count, such as "26 machines", at the row's end in the muted text: `MenuRowContribution` takes it as its fifth argument, and a window part fills a submenu's or a choice's count with the new `IWindowPartContext.provideMenuCount(place, provider)`, the member the second point above names, which gets the same context as the place's rows and follows the signals it reads; null or blank text shows none.
- On macOS, an app's main process no longer waits 9 to 33 seconds on a busy Mac before a window's parts start: the runtime launcher checks the discovery folder every 100 ms instead of watching it, since closing a macOS folder watch held the main process's event loop.
- `@noldova/desktop.build`'s `build --packaged` and `package` take `--with-fixture <id>` to add one of Desktop's own fixture modules to a package for its smoke, and the package report gains a `fixtures` field; `package` refuses it with `--signed`, and `release-publish` refuses a report that lists a fixture, so no release ships one.
- `@noldova/desktop.build`'s package smoke ends each of its waits, for the runtime's first answer and stop, a killed runtime, the main window, the sandbox's renderer filter and the AppImage copy's removal, after a count of checks as long as its old time limit, rather than at a clock deadline.
- Changes with no effect on the packages: CI's unsigned packages smoke a lasting pseudo-terminal across a runtime restart, and the root `package.json` lists `node-pty` in `dependencies` rather than `devDependencies`, which ships nothing.

## 0.0.29

Modules must act on two points:
- A class of a module's own that implements `IRuntimePartContext`, such as a test fake, adds its new members `listLastingPseudoTerminalsAsync`, `attachPseudoTerminalAsync` and `forgetPseudoTerminalAsync`, or it no longer compiles; a module that uses `FakeRuntimePartContext` needs nothing.
- A module that declares `Mod+F6` or `Mod+Shift+F6` for a web view pane in `webViews.json` moves to another key, or the build refuses it: the shell holds them for `desktop.focusNextRegion` and `desktop.focusPreviousRegion` on every platform, Ctrl+F6 and Ctrl+Shift+F6 on Windows and Linux, Cmd+F6 and Cmd+Shift+F6 on macOS, where Control+F6 belongs to the system.
  A command's default key on either of them is a collision the shell keeps, as with the shell's other keys.

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A module can start a lasting pseudo-terminal, one that outlives the runtime, by giving the start's options `lasting`, a `LastingPseudoTerminalOptions` with a key and the file URL of the module's node-pty entry.
  A terminal host, a process of Desktop's own started on the first lasting start, holds it, and the module lists, attaches to and forgets its terminals after a restart with `IRuntimePartContext.listLastingPseudoTerminalsAsync`, `attachPseudoTerminalAsync` and `forgetPseudoTerminalAsync`; an attach replays the kept output, up to 2 MiB per terminal, and continues it.
  A second start on a key the module holds fails with `PseudoTerminalKeyTakenException`, and an attach or forget of a key it doesn't hold with `PseudoTerminalNotFoundException`.
  Quitting the app ends every lasting terminal and the host unless the new device setting `desktop.keepTerminalsOnQuit`, off by default, keeps them; an update always ends them, and switching a module off ends its own.
  RUNTIME.md's "Lasting pseudo-terminals" says how.
- A module command's default key on F6 or Shift+F6, which the region commands hold, is no longer a collision: it runs that module's command while the focus is in one of its views, and F6 or Shift+F6 moves through the regions everywhere else, as does `Mod+F6` or `Mod+Shift+F6` anywhere.
  A web view pane keeps its rule: it declares F6 or Shift+F6 in `webViews.json` to take it inside its views.
- The keyboard shortcuts list in Settings shows every key a command holds, such as "F6, Ctrl+F6" ("F6, ⌘F6" on macOS), and notes on the region commands' rows that a focused part that uses F6 or Shift+F6 itself takes it.
- Changes with no effect on the packages: the macOS volume test of the runtime's folder protection gives creating and attaching its disk image one 30-second budget and detaches it at the test run's end, so it no longer outruns its limits on slower runners.

## 0.0.28

Apps and modules must act on two points:
- An app moves its own Angular packages, `@angular/common`, `@angular/compiler`, `@angular/compiler-cli`, `@angular/core`, `@angular/forms` and `@angular/platform-browser`, to exactly 22.3.2, and `@noldova/ui.components.angular` to 0.0.52 or later, below 0.1.0, with this version: `@noldova/desktop.window` takes `@angular/common`, `@angular/core` and `@angular/platform-browser` at exactly 22.3.2 and the kit from 0.0.52, which names Angular 22.3.2 exactly; a module's window package that names Angular's packages as peers moves them to 22.3.2 too.
  `@angular/cdk` stays at 22.3.0.
- A class of a module's or app's own that implements `IMainProcessWindow`, such as a test fake, replaces `loadFile(filePath)` with `loadURL(url)`, or it no longer compiles.

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A window part can ask the tab group that holds one of its module's tabs to draw an accent edge on chosen sides of its card, with the new `IWindowPartContext.showViewAccentEdge(name, sides, instance?, reach?)`, the enums `AccentEdgeSide` and `AccentEdgeReach`, and the fake's new member in `FakeWindowPartContext`.
  The group draws the edge in the accent color, or `Highlight` under forced colors, only while the asking tab is its shown tab, beside the tab row or from the content's top, and the ask ends when its function runs, the tab closes or moves to another group, or the part is deactivated.
- A window part can read which tab group holds one of its views with the new `IWindowPartContext.viewGroupOf(name, instance?)`, shaped like `viewDockOf`: the group's id, as tab-row commands get it in `tabGroup`, or `null` while the tab isn't open, following the tab as it moves and as groups split, merge or restore; `FakeWindowPartContext` answers it.
- A click into a view the moment its tab shows again no longer leaves the keyboard's focus on the window's own page: once the view's page has taken the press's release, the main process moves the focus into the view while the window's focused frame is still its own page, and the page then gets one `blur` and `focus`.
- The window's page loads from the main process's own scheme, `desktop-window://app/index.html`, rather than from `file://`, so it has an origin of its own, `desktop-window://app`, that no `file://` page, `data:` page or sandboxed frame shares; `MainProcessSettings.windowUrl` is that address, and the new `windowFolder` is the folder the scheme serves.
  The scheme answers only a `GET` of a file inside that folder, with its media type and `nosniff`; a page in the window's session can load its files but not fetch them, and no other session can reach them.
- Changes with no effect on the packages: the window app builds with `@angular/build` and `@angular/cli` 22.3.0, and the window's overlay-limit spec keeps its closing backdrop's fade under reduced motion, so its coverage no longer misses a line.

## 0.0.27

Modules and apps must act on two points:
- A class of a module's or app's own that implements `IRuntimePartContext`, such as a test fake, adds its new member `onWindowKeys`, or it no longer compiles; a module that uses `FakeRuntimePartContext` needs nothing.
- A class of an app's own that implements `IApplicationHost` adds its new member `setUserTasks`, and one that implements `IDockHost` adds `setMenu`, or it no longer compiles; an app that gives Desktop Electron's own `app` and `app.dock` needs nothing.

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A runtime part that keeps state under a window's key can drop what a window forgotten while the runtime wasn't running left: each time the main process connects, it sends the runtime, with the new shell method `desktop.windowKeys` and its payload `WindowKeyList`, the key of every window it will bring back, and a part hears that set through `onWindowKeys`, at once if it listens after the set arrived, and drops what it kept under any other key.
  The set is live, so a window that opens while it is on its way is never dropped; until the main process has connected, as in a runtime the command line started alone, no part hears anything.
  `FakeRuntimePartContext.raiseWindowKeysAsync` raises it in a module's tests.
- An app whose product sets `manyWindows` to `true` offers New window from the Windows jump list, the macOS Dock menu, the Linux desktop entry's actions, of both the Debian package and the AppImage, and its tray, with the new built-in tray item `newWindow`, which the build refuses unless `manyWindows` is `true`; a later launch with `--new-window` opens a new window, and an app with one window has its jump list cleared.
  `package:smoke --deb` checks the installed desktop entry's action.
- While a tab is dragged, the drop guides stay above every tab group's content, so a positioned layer a view raises with its own `z-index`, such as a terminal's link layer, no longer takes the drop from them: each tab group is its own stacking context.
- An update response whose status is outside 200 to 599 is answered as a refused feed as soon as it starts, and its fetch is aborted, rather than once the fetch settles or its caller aborts it.
- The command line's own quick calls, `status`'s and `commands`' and its module lookups, wait 30 seconds for the runtime rather than 600, so a runtime that accepts a call and never answers fails `status` as `Unavailable` after about 35 seconds; `run`, `quit` and a module command's own calls keep 600 seconds and `--timeout`.
- Changes with no effect on the packages: the repository's workflows and toolchain move to Node 26.14.0 with npm 11.21.3, and a failed update handoff's test says what the window and the runtime saw when it reads no reason.

## 0.0.26

Nothing needs a module or app to act: every change to the packages' API is additive.

- The `desktop.maximizeDock` command maximizes a dock, or restores it when it is already maximized, so an app can bind a key to it: with `{ "dock": "Left" }`, `"Right"` or `"Bottom"` it acts on that dock, with `{ "tab": "<tab key>" }` on the dock holding that tab, and with no arguments on the dock holding the current tab group; it is enabled while that dock is open and shown, and checked while it is maximized.
  A window part may run it through `runCommandAsync`, with no arguments, a dock, or a tab of its own module or of a module it depends on; a `tab` that names no tab of its own module or of a module it depends on makes `runCommandAsync` throw an `Error` synchronously.

## 0.0.25

Modules and apps must act on one point:
- A class of an app's own that implements `IFeedWebRequest`, such as a test fake of the session it gives `FeedSession`, passes its `onResponseStarted` listener the response's `statusCode` and `url` with its `id`, or it no longer compiles; an app that gives `FeedSession` Electron's own session needs nothing.

Nothing else needs a module or app to act: every other change to the packages' API is additive, but for one change of behaviour, in `FeedSession.fetchAsync`, below.

- A dock's tab row has a button, between Panel actions and the hide button, that maximizes the dock: the documents area hides, keeping its tabs, and each other open dock folds to its strip on its edge; the button then restores the dock's size, the saved layout keeps the maximize across a reload, and hiding the dock or showing another dock ends it.
  While the row's tabs don't fit, the button moves into "Show all tabs".
- An update response whose HTTP status is outside 200 to 599, which Electron's fetch rejects without its status, makes the check a refused feed, as any other status that isn't a success does, and the log names the status and the host, the feed's or a redirect's; `FeedRequestGuard.takeRefused` gives that response once.
  `FeedSession.fetchAsync` changes behaviour for such a response: it resolves with a response that is not ok, with that status, where it rejected before, so code of an app's own that calls it and took the rejection for an unreachable feed now reads the status, as for any other status that isn't a success; it still rejects when the fetch fails with no such status.
- On Linux and macOS, ending a program's process groups forcefully counts a group whose processes are all zombies as ended, so a zombie its parent doesn't reap no longer holds the stop to its end time or gets reported as still running.
- The foreground program of a terminal that is left a zombie reads as none, rather than failing the read.
- Test changes with no effect on the packages: the Windows API fixture counts a real program it ended as exited at once, before Node has reaped it.

## 0.0.24

Modules and apps must act on one point:
- A class of a module's or app's own that implements `IWindowPartContext`, such as a test fake, adds its new member `windowKey`, or it no longer compiles; a module that uses `FakeWindowPartContext` needs nothing.

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A module knows each window by a key that stays the same across restarts, `main` for the first window and `window-<uuid>`, a random UUID, for the others, so it can keep what belongs to one window, such as the folder it works in, and get it back with that window.
  A window part reads it as `context.windowKey`, a runtime part's handler as `RequestContext.windowKey`, and a command's handler gets it too; the command line's requests carry none.
- `desktop.windowClosed` carries the window's key and `isForgotten`, which a part's `onClientClosed` listener reads as `ClientClosure.windowKey` and `ClientClosure.isForgotten`: a window is forgotten when it closes while others stay open, so the part drops what it kept under the key, and the last window closed, or each window a quit closes, keeps its state for the restart.
- A module's `menus.json` place may name its `icon`, which its submenu shows in place of the chevron; the build refuses a blank one, and a name the kit doesn't have is logged against the module once and keeps the chevron.

## 0.0.23

Modules and apps must act on three points:
- `@noldova/desktop.window` needs `@noldova/ui.components.angular` 0.0.48 or later, below 0.1.0.
- A class of a module's or app's own that implements one of these interfaces, such as a test fake, adds its new member, or it no longer compiles: `IWindowPartContext` adds `registerPathOpener`, and `IApplicationHost` adds an `open-file` overload of `on` and passes the other instance's arguments, folder and data to its `second-instance` listener; a module that uses `FakeWindowPartContext` needs nothing.
- `IDocumentMarker.glyph` is `string | null`, `null` drawing a filled dot, so code that reads a marker's glyph as a `string`, such as a helper that returns it or a test that calls `startsWith` on a recorded marker's glyph, handles `null`; a module or app that only builds markers needs nothing.

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- An app that allows many windows follows the platform when it is launched again: on Windows and Linux a second launch opens a new window, cascaded from the window focused last, and on macOS it brings the app forward, as before.
- A launch path opens in a window: on Windows and Linux the first positional argument of a launch, resolved against the folder it ran in, and on macOS the paths macOS asks the app to open, such as a file dropped on its Dock icon.
  A window part takes it with `context.registerPathOpener(open)`, one opener per window; a second is refused with `PathOpenerTakenException`, and with no opener the window opens without the path and the main process logs it.
- A command-line call, `--command-line`, ends with its exit code whatever state the app's packages are in: when they cannot load it prints why and exits with 1, and it neither opens the app's profile nor takes its single-instance lock.
  `CommandLineStart` is new in `@noldova/desktop.electron`.
- A menu item whose command no module registered is left out of its menu, in the menu bar, toolbars, context menus and tab rows, instead of showing as a disabled row titled with the command's name; a group whose rows are all left out goes with its separator, and an item shows once its command registers.
- A view's or document's own toolbar band, `<nol-view-toolbar-band />`, shows on its tab page's background, the panel colour in a covering tab and the window colour in a docked one, instead of a darker strip across the top of a covering tab; the window's own band keeps the window colour.
- A document's marker, as a window part gives it to `openDocument` or `updateDocument`, takes an optional tone, `DocumentMarkerTone.Accent`, `Neutral`, `Warning` or `Danger`, and an optional placement, `DocumentMarkerPlacement.Start`, before the title, or `Close`, in the close button's place, where the close button shows under the pointer; a marker whose `glyph` is `null` draws a filled dot, so a module can mark unsaved changes with a dot where the close button is.
  A marker without them keeps the accent tone, before the title.
- Build changes with no effect on the packages: the build's first `npm ci`, and `package-app.yml`'s install step, run `npm ci` again up to three more times after a read the registry stalled or reset, 5, 30 then 60 seconds apart, and stop once the next run would start more than 10 minutes after the first.

## 0.0.22

Modules and apps must act on two points:
- A class of a module's or app's own that implements one of these interfaces, such as a test fake, adds its new member, or it no longer compiles: `IWindowPartContext` adds `registerCloseCheck`, `IQuitHost` adds `askAllAsync`, and `IWebViewContents` adds `sendMouseEvent`; an `IWebViewEngine` of its own passes the view's name to `watchAttach`'s `claim` as a third argument, and a module that uses `FakeWindowPartContext` needs nothing.
- A module that puts text it doesn't write, such as an agent's, into a permission request's title, its labels or a detail's label removes control and bidirectional control characters from it first, or the request is refused; a tab counts as one.

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A window part can keep a document tab open through a close check: `context.registerCloseCheck(document, check)` gets asked before a tab of that document closes, and its answer of `false` keeps the tab, so a module can show its own Save / Don't save / Cancel prompt; closing a window, and quitting, ask the window's checks in turn before anything is saved; a document kept open keeps its window, and a quit ends as `QuitAnswer.KeptOpen`, which the command line reports as cancelled, and a check asked again while it runs joins the running ask.
- A window part's context calls, and the functions they return to withdraw what they registered, run untracked, so a part can call them from an effect without the effect rerunning on the signals they read.
- An app can open more than one window, each with its own tabs, when its `package.json` sets `desktop.product.manyWindows` to `true`: File › New window, `desktop.newWindow` and its default key `Mod+Shift+N` open one; each window keeps its bounds and layout under its own key, `window-list.json` brings every window back after a restart, and a window closed while others stay open is forgotten through the runtime's new `desktop.forgetWindowState`; an app that says nothing keeps one window, as before.
- A document or view whose tab is shown again, by a click on its tab, Next or Previous tab, or the close of the tab in front, gets back the element its page last focused, such as the row of a list the person was moving through, rather than its tab; the tab takes the focus when that element is gone or takes none.
- `TimeFormatService` gains `timeWithSeconds` and `dateTimeWithSeconds`, the `desktop.timeFormat` and `desktop.dateTimeFormat` forms with the seconds after the minutes, such as `2:04:07 PM`, so a module can tell apart things made within the same minute.
- A module can declare a `List` setting, an ordered list of non-blank text items with a default and an optional check of each item; Settings shows its items with Edit and Remove, then Add item, and a `Text` setting a module turns into a `List` keeps the person's value.
- A permission request's title, labels and details' labels refuse every control character, the line and paragraph separators and Unicode's bidirectional controls.
- A tool result's 2 MiB limit counts the call's permission requests, and a call makes at most 1,000 of them; a later one is denied.
- A Mac copy installed from the `.pkg` belongs to the administrator at the screen, so Restart to update asks for no password; a copy that stays root's says before the restart that macOS will ask for one, and waits for it with no time limit.
- A web view whose new page loses its renderer or fails its first load before the window binds it is closed, with a line in `main.log`, so its navigation no longer waits forever.
- A moved tab's view claims only the new page of the view it names, so a second tab of the same module no longer stays blank.
- A press the window catches on a view's own element, the moment its tab shows again, is sent on to the view's page.
- The runtime's request for a module's open web views waits at most 30 seconds for the main process, then fails as `TimedOut` with a log line naming the module.
- `documents/WEB-VIEWS.md` states that a page that paints no content takes no click for up to half a second after it loads, the engine's own limit.
- Test changes with no effect on the packages: the window test servers keep their connections open for the whole run, and the refused-frame test reads the frame's title only once its refused page has committed.
- The workflows are pinned to .github v2.60.2, and Playwright to 1.65.1.

## 0.0.21

Modules and apps must act on two points:
- `@noldova/desktop.window` needs `@noldova/ui.components.angular` 0.0.47 or later, below 0.1.0.
- A class of an app's own that implements `IMainProcessEnvironment`, such as a test fake, adds `resourcesFolder`, or it no longer compiles; code that only receives one needs nothing.

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A web view's next navigation or new window reads as the person's link, with `fromPress` or `fromLink`, only after a link click that followed the person's own press: a click the runtime part relays, or one that a relayed key brings, isn't recorded, and the page forgets a recorded click once each relayed input settles.
- Settings › About always has a Licenses heading with a Show license files link, which opens the `licenses` folder an installed app ships in its resources; `IMainProcessEnvironment` gains `resourcesFolder`.
- Documents asked for while the saved layout loads open in the order they were asked for, whether the shell or a module asked, so the last one ends in front.
- When the build reads a file again after `fstat` answers `EINVAL`, it writes one line to its error output naming the file, the system call and the code.
- When SQLite fails to read or write a runtime database's files, the runtime throws `DatabaseIoException`, which `@noldova/desktop.runtime` gains: its message names the file and SQLite's extended code, and it keeps the SQLite error as its cause, with that error's `code`, `errcode` and `errstr`.
- Test changes with no effect on the packages: the live-views spec waits for the note's runtime lines before it scrolls the note, a flake proof of an end-to-end spec builds the UI workflows once, before its runs, and the macOS local-socket check clones Node.js with `cp -c` rather than copying it in full.
- The workflows are pinned to .github v2.56.0, and the ui-components packages to 0.0.47.

## 0.0.20

Modules and apps must act on two points:
- `@noldova/desktop.window` needs `@noldova/ui.components.angular` 0.0.45 or later, below 0.1.0.
- A class of a module's or app's own that implements `IWindowPartContext`, such as a recording test fake, adds `productName`, or it no longer compiles; a module that uses `FakeWindowPartContext` needs nothing.

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A window part learns the name of the app it runs in from its context's `productName`, the name the window starts with, so a module that shows or sends the app's name, such as in a token's description, names no app itself; `FakeWindowPartContext` stands in for it as a property a test answers.
- Once the main process is released, for a crash recovery, an exit or a quit, no window opens before it exits: not when the tray icon goes, not from a second instance, the macOS Dock or a late start, and a quit or update restart already in flight goes on without asking.
- F10 and a lone Alt leave alone a key a field handled or one typed during composition, and a module action's tooltip names its key while the action can run.
- A search source withdrawn while search is open has its calls aborted, loses its results and is asked no more; a source's failure is logged to the window's log under its module, and a saved layout the window can't read is logged there with the reason, without the layout's names.
- The packages make their temporary folders through `FolderCreation`, which keeps a folder a Windows Dev Drive answered `EPERM` for; `@noldova/desktop.runtime` gains `FolderCreation.createTemporaryAsync`, and its testing entry `TemporaryFolderFixture`.
- A test change with no effect on the packages: the child program host's tests make their temporary folders the same way.
- The ui-components packages are pinned to 0.0.45.

## 0.0.19

Modules and apps must act on one point:
- `@noldova/desktop.window` needs `@noldova/ui.components.angular` 0.0.39 or later, below 0.1.0.

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A tab row too narrow for its tabs scrolls sideways again, in the document groups and the docks alike: a vertical wheel over the row scrolls it, a thin overlay thumb at its bottom edge shows while the pointer is over the row and drags, and the active tab, or a tab that takes the focus, scrolls into view whole between the row's start and its buttons, moving only the row.
- Desktop's own window writes its dates through `TimeFormatService`, so About, the Modules list, the notifications popover and the toasts follow the `desktop.timeFormat` and `desktop.dateTimeFormat` settings as they change; the Window dates check refuses `Intl.DateTimeFormat`, `toLocale*String`, `formatDate`, `DatePipe` and the `date` pipe in the window's source.
- A module's settings page reads the Settings document's `WindowPartTokens.shown`, so a page that pauses while hidden pauses while another document is in front of Settings, and Escape in a text setting's field puts the stored text back and drops a refused entry and its message, as it does in a number setting's.
- At a first start with a saved layout, a document a part asks for after it has activated, while a later part still activates, opens as the person's documents do, so a command run in that time, such as TeamRun's "Connect outside agents", opens its document.
- A runtime's idle grace starts only once its first client has connected; until then it waits for its launch timeout, 20 s by default or the launcher's own, `RuntimeOptions.launchTimeoutMilliseconds` and `--launch-timeout`, and a runtime no client reaches by then stops, writes why to its standard error and exits with code 1.
- A test change with no effect on the packages: the Windows ender's stop-limit test names the phase it waits in and bounds its waits.
- The workflows are pinned to .github v2.54.0, whose Windows arm64 install and package-test job works on a Dev Drive, and the ui-components packages to 0.0.39.

## 0.0.18

Modules and apps must act on four points:
- `@noldova/desktop.window` needs `@noldova/ui.components.angular` 0.0.36 or later, below 0.1.0; since 0.0.34 the kit types its icon inputs as `IconName`, so a module's own string passed to one is narrowed first.
- Every Noldova Desktop package needs the `@noldova/context.*` packages it uses at 0.0.18 or later, below 0.1.0.
- An object of a module's or app's own typed `IProductTitleBar`, such as a test fake, adds `documentTabs`, or it no longer compiles.
- A class of a module's or app's own that implements `IWindowPartContext`, such as a recording test fake, adds `timeFormats`, or it no longer compiles; a module that uses `FakeWindowPartContext` needs nothing.

Nothing else needs a module or app to act: every other change to the packages' API is additive.

- An app can put the document tabs in the title bar with `desktop.product.titleBarDocumentTabs`, false by default: the tab row of the first document group in reading order, the top-start one, stands after the row's buttons, with the search field after it, and works as it does in its group; an app that leaves the option out keeps the centred search field and every group's own tab row.
- A window part can open a view's instance without expanding its collapsed dock, with `context.openView(name, instance, title, { revealDock: false })`: the instance's tab comes to the front of its group and the dock stays collapsed; leaving the option out keeps today's open.
- A module shows dates and times in the person's `desktop.timeFormat` and `desktop.dateTimeFormat` through `TimeFormatService`, a service of the window's root injector that is also `context.timeFormats`, with `time`, `dateTime`, `shortDateTime`, `date`, `shortDate` and `weekdayTime`; its tests use `FakeTimeFormats` from the testing entry.
- The window exports `UndoProviderTakenException` and `InAppBrowserTakenException`, so a module can catch the refusal of a second undo provider or in-app browser by its type.
- An icon name the kit doesn't know, such as one from a module built against a newer kit, shows as no icon, or as the view's or the top-bar action's default glyph, and never throws; the window logs it once per module and name.
- In a title bar with document tabs, the search field keeps its 12rem minimum in a small window, such as 921 × 648 on a 1024 × 768 screen, so the tabs fold into their menu instead of the field running over the action button and the window controls.
- Reset the layout gives the layout of a first start with no saved layout: every open view not shown by default closes, instances included, and the open documents stay, in their order, with the active one.
  Before any view closes, the reset runs the save steps of each part that owns one of those views, as on closing, and again for a view opened while they run; a step that rejects leaves the layout as it was, with a notification naming the module, "<module> couldn't save, so the layout wasn't reset", so the person can reset again once it saves.
  The reset saves at most three times: when the third pass's save steps open another view still, it stops as if a step had rejected, naming the module that owns that view.
- A dock's header and its tab strip end their last action's glyph where the page's content ends: the content's inline padding inside the panel, 0.75rem in the default theme, the same inset as the tab icon and the page's text at the start.
- The build reads every file of an installed module, and each staged package's manifest and license, through a file handle when `fstat` answers `EINVAL`, as it once did on a Windows Dev Drive, where the read failed the build.
- `noldova-desktop-build install` records an install without running `npm ci` again when `node_modules` already holds exactly what `package-lock.json` locks, so an app's first install no longer installs its packages twice.
- The window's edit target writes its signals outside the update that moves the focus, so such an update no longer logs `NG0600`, and removes its focus listeners when it is destroyed.
- Test and check changes with no effect on the packages: the tests' read fixture counts a file read once it has finished, the socket reader's real commands run in its tests without the 10 s limit, and the recorder's tests sum up the socket and memory state from given listings; marking a draft pull request ready no longer runs its workflows again on the same commit; and the README names the shared workflows at the version they're pinned at.
- The workflows are pinned to .github v2.52.0, the ui-components packages to 0.0.36, and the context packages to 0.0.18.

## 0.0.17

Modules and apps must act on two points:
- A class of a module's or app's own that implements `IWindowPartContext`, such as a recording test fake, adds `provideUndo`, or it no longer compiles; a module that uses `FakeWindowPartContext` needs nothing.
- `@noldova/desktop.window` needs `@noldova/ui.components.angular` 0.0.32 or later, below 0.1.0.

A web view declaration that lists one of the five methods newly refused below no longer builds; none of the modules lists them.
Two changes to the electron package's API are not additive, and neither has a caller or implementer outside Noldova Desktop, since an app starts the package's `main.js`: `MainProcess.startAsync` takes a required `readUpdateFeed`, and its `createUpdater` takes the feed in place of `isPackaged`; and `ITrayHost` gains `createMenuIcon`.
Nothing else needs a module or app to act: every other change to the packages' API is additive.

- A window part may run `desktop.openSettings` with its context's `runCommandAsync`, beside `desktop.search`, so a module's link can open Settings on one of its pages; every other Noldova Desktop command is still refused.
- An app lists its tray menu's items in `desktop.product.tray`: the built-in rows in its order, separators, and rows that run a module's command, each with an optional icon and a dark one, and labels of its own for the built-in rows; the build refuses an invalid entry, naming its field, and an app without a list keeps today's menu.
- An app can show its name and an icon at the start of the window row, with `desktop.product.titleBarName` and `desktop.product.titleBarIcon`, a PNG or SVG file from the app's tree or a `data:` URL.
- A window part can give the window its own undo with `context.provideUndo({ canUndo, undoAsync })`, so Edit → Undo and Mod+Z reach it while nothing editable has the focus; one provider at a time takes Undo in a window, and a second is refused with `UndoProviderTakenException`.
- A document or a view declares a preferred width in rem, `preferredWidth`, and while it is the active tab of the active document group the side docks give way to it, shrinking to their minimum and then closing to their strips, the right one first; a dock the person opened or hid stays as they left it.
- A package whose licence calls for its complete source to go with the app, such as a GPL program it ships, names that source's pages and files in `noldovaDesktop.sourcePages` and `noldovaDesktop.sources`; the licence notice lists each file's address and SHA-256, and the release notes link the pages.
- Every web view keeps the same-origin policy on and refuses insecure content in a secure page, whatever its element asks.
- A web view declaration can no longer list `DOM.setFileInputFiles`, `Input.dispatchDragEvent`, `Input.setInterceptDrags`, `DOM.getFileInfo` or `Input.setIgnoreInputEvents`, which could hand a page the person's files, read their paths, or lock the person out of the page.
- Keys typed while a forwarded shortcut's answer is pending, and a shortcut the window didn't run, reach the guest the view is bound to once its page is ready, so a move in that wait no longer loses them.
- A relay event over its 64 KiB limit is cut in one pass, so the work no longer grows with the number of texts times the event's size.
- A build that isn't packaged checks for updates only from a feed on this machine, so a development build never asks the production feed.
- The settings' mode choice offers Light, Dark, System, in that order, with System still the default.
- A build or the runtime keeps a folder that exists when Windows answers `EPERM` for creating it, as it can on a Dev Drive.
- The Windows package smoke names what stays in an install folder after the uninstall, and expects a shared install folder that another app still uses to stay.
- A launch that no runtime owns is refused as soon as its deadline passes, where a deadline passing between the launcher's two clock reads made it wait for the launch limit, 60 s by default.
- Test and check changes with no effect on the packages: the test fixtures throw named exceptions and use named classes in place of tuples, the packaging files' tuples are named classes, the title bar's zoom test zooms from an emulated viewport, the foreground group reader's tests give the unreadable leader an id of its own, the Angular tests print memory state on a Windows socket failure, and the serial run's stepping fixtures hold past their step, so a slow runner no longer fails their timing checks.
- The workflows are pinned to .github v2.50.0, and the ui-components packages to 0.0.32.

## 0.0.16

- A window part's `IWindowPartContext.returnView(name, instance)` gives a group's front back to the tab that was in front before the part's last `openView` of the instance that brought its tab forward, such as a detail view the part showed for a document the person leaves, without moving the focus or the group the tab commands act on.
  It does nothing when no open brought the tab forward, or since then the person chose a tab in that group, moved, closed or added a tab there, or another open changed the group; the testing fake records it as it records `openView`.
- Closing the active tab makes the tab that was active before it, still open in its group, the active one, and only a group with no such tab makes the neighbour active as before; the saved layout keeps each group's order.
- On a workspace shorter than the default 1280×800 window's 46.5 rem, the bottom dock's default height gives way in proportion, down to the dock's minimum, so a 905×616 window's bottom dock is 10 rem; a height the person chose stays as it is.
- The Windows package smoke gives the app's start as another user 120 s, since signing a new account in can take tens of seconds, and writes when the account got access to the app's folder and when it was signed in.

## 0.0.15

- A view or document can show its own toolbar band: a `toolbar` place in `menus.json` may name a `band`, one of the module's own views or documents, and its page shows that band with `<nol-view-toolbar-band />`, with the window band's look, dragging, new rows and Toolbars menu.
  Each band keeps its own arrangement, a toolbar never moves between bands, and the window's band behaves as before.
- A runtime part's `IModuleSettings` says through `isDeviceKnown` whether a device setting it reads already holds its device's value, and `onDeviceKnown` tells the part the moment the runtime learns its device, whether or not a value is stored.
- A web view's `NavigationRefused` carries `fromPress`, `true` only when the person's own click on a link started the refused navigation, so a module can let it through, and `NewWindowRequested` carries `fromLink`, `true` only when the person's own press on a link asked for the window, whether or not a handler's `window.open` took the press first.
- Back, forward and reload check the page again after their address check, so a tab moved during the check acts on its moved page and a closed one does nothing, and a command that fails gets its answer instead of none.
- The domains a module turned on with a view's debugger, such as `Runtime`, are turned on again on the view's new page after a move to another group, a dock or a dialog.
- An open of a web view for a window that closed or reloaded while the modules' web view declarations were read is refused, and so is one the old page sends during a reload, so no view stays that no window owns.
- Clearing a view's profile ends the calls still waiting for its page to attach, as closing the view does.
- A keep of the web views' history before a tab moves is answered even when one view can't keep its history, which logs a line and no longer blocks the window's page.
- A main process that loses its runtime checks the launch barrier again after a check that failed without a connection, so it quits when another main process closes the installation.
- Close all moves the focus afterwards, as Close, Close others and Close to the right do, so the focus no longer falls to the page when the group goes away.
- The Windows installer and uninstaller find the running app without PowerShell or WMI.
- `@noldova/desktop.window` needs `@noldova/ui.components.angular` 0.0.28 or later, below 0.1.0.

## 0.0.14

- A permission request's detail, `IPermissionDetail`, takes an optional `isBare`: when `true`, a permissions module shows the value without its label, which still names the item to assistive technology; absent, it counts as `false`.
  Any other value refuses the request as invalid details, and the details' 80 KiB limit counts the field.

## 0.0.13

- A tool call that ends with no permission request waiting gives up its resource's turn before its answer reaches the caller, so another session's call sent on that answer is no longer refused as held by another agent session, a regression in 0.0.12; a call that ends while its request waits still keeps the turn until the request is answered.

## 0.0.12

- A module that reads a device setting without naming a device, through `IModuleSettings.read` or `onChanged`, reads the device this runtime serves; the runtime asks the main process for it once settings are registered, a device setting reads as its default until then, and `onChanged` then reports each setting stored for that device.
  Modules never see the device's id.
  The `desktop.updateChecks` setting's description now covers the version checks modules make on the person's behalf.
- Once a runtime part's context is disposed, work of the part that still runs registers nothing: `register`, `onSessionEnded`, `onSessionStopped`, `onStopped`, `onResumed`, `registerAnswerer`, `onRevoked`, `registerMethod`, `registerCommand`, `publishService`, `onClientClosed`, `onDependencyChanged`, the settings', app windows' and shortcuts' `onChanged`, `onViewEvent` and the relay's `onProtocolEvent` add nothing and return a registration or stop function that releases nothing, after the checks a live context makes.
  `declareEvent` returns a channel whose `publish` and `publishTo` throw `EventWithdrawnException`, `postNotification` returns a handle that posts nothing, `beginWork` returns an already cancelled work item, and `openSession`, `startProcessAsync`, `startPseudoTerminalAsync`, the web views' `navigateAsync`, `actAsync`, `setAllowedOriginsAsync`, `setControlledAsync` and `clearProfileAsync`, and the relay's `sendAsync` throw or reject with the new exported `ModuleDeactivatedException`, so the part's next activation no longer fails on what its late work registered.
- An app's tools keep one context registration for all their tool sessions and drop each session as it ends, so ended sessions no longer stay in memory until deactivation.
- A tool call that returns while a permission request it raised still waits keeps its resource's turn until the request is answered; a session's end or stop, or the tool's `unregister`, withdraws that request with `SwitchedOff`.
- A module gets a page call's answer once the engine answered and either the renderer round trip ended or the main frame's navigation that the call started has reached the module, so a call that starts a navigation no longer waits for the next document's answer, or forever when the server never answers; the window's `End` notice still waits for the round trip.
- A moved web view whose restore the engine reports as failed while the page still loads is scrolled back once the page shows the kept address and stops loading, and a keep that comes while the restored page waits for its scroll-back keeps the position it is to be scrolled to; each case writes a line to the main process log.
- When a window's renderer goes away, the main process ends that page's file grants and shares, as a window's close does, instead of leaving them until they expire.
- A layout change made less than 500 ms before a reload is kept: the page sends a pending layout when it hides, and the main process answers the reloaded page's read only once every earlier write has landed, or with the layout kept before a write that failed, with a line in its log.
  A layout write has 5 seconds to answer, through a new optional `timeout` argument of `RuntimeCaller.callAsync`.
- The window's saved bounds survive a read the runtime refuses, which no longer lets the next save write the default bounds over them, a window saved below 640 by 480, whose size is clamped to the minimum, and a window that closes before its restore; restored bounds of which fewer than 160 pixels of the top row lie on any display's work area move into the work area of the display that shows most of them.
- On macOS, the standard menu bar comes back when the window whose menu it shows closes.
- A tab row, in a document group as in a dock, shows only whole tabs and no longer scrolls; the tabs that don't fit are hidden, the active tab always shows in place of the last tabs before it, and "Show all tabs" lists every tab.
  The arrow keys, Home and End still reach every tab, and the tab they reach shows in the row.
- The focus no longer drops to the page when a focused control goes away: Reset in Settings hands it to the row's control, opening a settings page to the page's first control, a notification's Dismiss to the next or previous row's Dismiss or the popover, and a keyboard press that opens a dock with no rail to the view's tab.
  When the window's parts finish loading, the workspace gives the focus back to the active tab only while it is still lost, so it stays where the person moved it.
- When the person answers Wait again, or Wait then Stop work, while the first Wait attaches, the main process attaches once; a connection that replaces the current one closes it, and only the connection accepted last reconnects on its end.
- `@noldova/desktop.runtime` exports `StaleFileRemoval`, which lets only one process remove a file judged stale and only while it still holds the judged text, and `RemovalUnclaimedException`; `Installation.removeAsync` takes over a stale launch barrier through it, so racing processes end with one holder, and the update check lock is taken over and released the same way.
- A main process without a runtime connection quits when another main process's update has handed off a version other than its own build's (`HandedOff`), not only when the barrier is `Closing`.
- Linux updates are signed: a signed Linux build signs the AppImage and the Debian package with Ed25519 using `LINUX_UPDATE_SIGNING_KEY`, ships the public keys from `LINUX_UPDATE_PUBLIC_KEYS` in the product file as `linuxUpdateKeys`, and `release-assets` writes each file's `signature` into `latest-linux-<arch>.yml`.
  The app installs an AppImage or Debian update only with a valid signature by a key it ships, checked at download and again at the handoff, which otherwise rejects with `UpdateUnsignedAtHandoffException`; copies installed before the first signed Linux release take that release on its SHA-512 alone.
  `linux` may be listed in `desktop.signedPlatforms`, and a release to the app's update feed is refused without it; `feed-check` requires each Linux file's signature by a key in `LINUX_UPDATE_PUBLIC_KEYS` and refuses a Linux target when it is empty.
  `package-app.yml` and `release-app.yml` pass the keys, so an app adds the secret, the variable and `linux` before its next release, as `BUILD.md`'s Signing says.
- A Debian update installs through `resources/linux-update-install`, a script the package installs under `/opt` with a polkit action of its own, which copies the file, checks the copy's size and SHA-512 and installs that copy with `dpkg`; the handoff refuses with `DebianUpdateInstallerMissingException` when the script isn't owned and writable by root alone, and the script's refusals reach the app as `DebianUpdateArgumentsRefusedException`, `UpdateChangedBeforeHandoffException` or `DebianPackageNotInstalledException`.
  `package-smoke --deb` checks the installed script and polkit action.
- An AppImage whose folder the app can't write is refused before anything downloads or stops, with the reason, through `AppImageReplacement.refusal` and `AppImageHandoff`'s new optional `folderRefusal`.
- A build command that reaches its time limit has its whole process tree ended, and the run settles once that tree is gone, within a bound, even while a grandchild holds its output; a tree that can't be ended rejects with a `BuildException` naming the command.
- `install --shard` and `build --shard`, which the root `build` script passes from `SHARD`, build only what a part of a split test run checks.
- The release's lists sort by Unicode code point rather than by the runner's locale; `@noldova/desktop.build` takes `@noldova/context.collections` as a new peer.
- `package-app.yml` and `module-range.yml` restore the Angular tests' browser from the cache instead of downloading it on every run.
  `module-range.yml`'s install keeps every package the caller's lockfile holds at its locked version, and fails when a folder holds another version.
- Every package's `@noldova/context.*` peers are `>=0.0.12 <0.1.0`, and the context packages are pinned at 0.0.12; `@noldova/ui.components.angular` is pinned at 0.0.25, and the window package's peer on it is `>=0.0.25 <0.1.0`.
  The workflows are pinned at `.github`'s v2.41.4, and `actions/create-github-app-token` at 3.3.0.
- Tests: the build package's fixtures create a folder only when it is missing; the volume test hands a busy eject to the run's end; the serial test runner prints each thrown error's stack and fields and names the step a test was in at its time limit; `test:ui:ci` starts, ends and waits for its own session bus; the silent-main-process test expects the window's timed-out layout write; `npm test -- scripts` runs only the script tests; the README describes the flake proof's display, and `WEB-VIEWS.md` states that a page gets no key before its first contentful paint.
  The packages are unchanged by this.

## 0.0.11

- When the origin check refuses a frame's navigation, or a frame's load or redirect, the view raises `FrameNavigationRefused` with the address, its origin, `isRedirect` and the frame's `frameId`, and the host shows its own refused page in that frame, in the window's colours; `NavigationRefused` stays the main frame's alone, and a module built before this event ignores it.
  The page says "`<name>` doesn't open `<origin>`", with the name a window part gives `context.webViews.openAsync` in its new optional `{ name }`, or "This view" without one; it names the origin only when the frame itself started the navigation, and says "this address" otherwise, so a page can't read where another origin's redirect or its parent sent the frame.
  The origin check lets that page through once, only in that frame and only at its exact address; every other `data:` address stays refused.
- A moved web view's restored page reads its scroll without a time limit, so a busy machine no longer loses the scroll there; a keep or a scroll-back that gives up writes a line to the main process log naming the view and why.
- A right-click in a tab's rename field opens the field menu (Cut, Copy, Paste) again, and the rename goes on once that menu closes; `@noldova/ui.components.angular` is pinned at 0.0.20, and the window package's peer on it is `>=0.0.20 <0.1.0`.
- The build retries a browser's or Electron's install only after a network failure that another try can fix, such as `ECONNRESET`, `ETIMEDOUT`, `EAI_AGAIN` or a 5xx, 408 or 429 answer, and fails at once naming any other failure; an Electron install that leaves no binary fails at once.
  `npm ci`'s retry after a dropped read or download waits 5 seconds before its second run.
- A Windows installer that packaging stops at its time limit is reported with what it left: the install folder's files, each `ns*.tmp` folder the installer made under the temporary folder with its files and sizes, and which of its processes still run.
- Tests: the docking test that resizes a dock waits for the dropped tab's focus first.
  The packages are unchanged by this.

## 0.0.10

- A `NewWindowRequested` event carries `fromPress`, following a browser's popup rule: each press of the person's own mouse button, key or touch in a view, but Escape or a modifier alone, gives the view one activation for 5 seconds, and the first new-window request after it uses it up and gets `true`; every other request, including the second one from the same press, gets `false`.
  An event without `fromPress` is accepted until 0.1.0, and `WEB-VIEWS.md` now describes `disposition` as the engine gives it.
- A window part's `context.runCommandAsync` rejects with `CommandNotEnabledException`, without running the command, when the command is not enabled for its arguments, as the published API says; after the runtime starts again, a runtime command a part runs from `reconnectAsync` is judged on the new runtime's states.
- A window whose update hold is set after the update ended releases the hold and saves what is unsaved, so its later moves and sizes are saved again.
- `IFeedResponse` has an optional `body`, the response's stream, and the feed provider cancels it when it refuses an answer without reading it; `feed-check`, third-party package downloads and the signing package download cancel a refused answer's body too, so a server that keeps the body open no longer holds the command until its timeout.
- The search palette gives its quick input the query its items answer, so Enter waits for a new query's results, and then opens the selected row, such as the Best match, even while a late source is still answering.
- `feed-check` waits for a file the update information lists that the feed doesn't serve yet, trying again every 15 seconds until `FEED_WAIT_SECONDS`, as it does for the update information.
- `release-publish` checks again, before it makes the release's draft and before it tags and publishes it, that its version is newer than every published release, so a version another run overtook after this run's check isn't published.
- `release-publish` replaces a file of a draft an earlier run left that differs from this run's build, saying so in the log, and publishes the draft with this run's notes; a file that differs after this run's own upload still fails.
- The release notes name the targets whose packages the run built but never installed or started, such as ARM64 packages built on an x64 runner; a package report has a fourth field, `started`, which `package:smoke` sets after a passing run, and a report without it no longer reads.
- `release-app.yml` keeps `desktop.build` and its `@noldova` peers 35 days, so `publish` and `feed` find them however long the approvals wait, and `publish` fails naming the targets whose release files expired after 14 days.
- `desktop.product.name` refuses `#`, which `gh release upload` reads as a label, `%`, `!`, `$`, a backquote, `/ ? < > : * |`, `[ ] { }`, control characters, a dot or space at its end and the names Windows reserves; `desktop.product.publisher` refuses `%`, `!`, `$` and a backquote too, which the generated command scripts would read.
- Packaging leaves out every other target's `native/<platform>-<arch>/` and `prebuilds/<platform>-<arch>/` folder, whatever platform and processor it names, such as `prebuilds/win32-ia32/` or `prebuilds/darwin-x64+arm64/`.
- `package:smoke` refuses to install where the machine already holds the app, and a Debian or macOS install that fails removes what it placed.
- `package:smoke` finds an AppImage's mount under a folder whose path holds a space, a tab, a line break or a backslash.
- Signed macOS packaging shares one 70-minute limit across electron-builder, which notarizes the app, the disk image's notarization and stapling, and the checks after them, and fails naming the process the limit stopped; the disk image's notarization waits 45 minutes instead of an hour, and `package-app.yml`'s "Make the package" step gets 85 minutes for signed macOS.
- A release holds a lock, the ref `refs/locks/release`, from its publish through its feed check, so two releases close together publish one after the other; a lock whose run has ended is taken over, and a new `unlock` job lets go of it however the run ends.
  `release-app.yml`'s `publish` job needs `actions: read` and waits up to 90 minutes for the lock, the `unlock` job needs `contents: write`, and the `check` job refuses a `desktop.build` without the `release-lock` command, so an app moves its `release-app.yml` pin and `desktop.build` together.
- Packaging tries a third-party tarball's download again, up to 4 attempts 15 seconds apart, after a network error or an HTTP 408, 429 or 5xx answer, and says each retry in the step's output.
- An addon build that needs Node.js's headers, every Windows addon and a POSIX addon on a Node without them, downloads them first with `node-gyp install`, tried again 15 seconds later after node-gyp's "Completion callback never invoked!" stall, up to 3 tries; any other failure, or a third stall, fails the build naming the download.
- `package-app.yml`'s install step runs `npm ci` once more after a download a reset connection cut short, which npm logs as `ECONNRESET` and `network aborted`, as it already did after a stalled read.
- On Windows, the runtime's forced end gives what it killed the whole end time, `ProcessSettings`' time for killed programs to end, from when it has listed the processes rather than from before it lists them, so a slow listing no longer uses that time up.
- `@noldova/desktop.build` and `@noldova/desktop.runtime` need `@noldova/context.text` 0.0.9 or later, below 0.1.0; `@noldova/context.core`, `context.exceptions` and `context.json` are pinned at 0.0.9, `@noldova/ui.components.angular` at 0.0.19, and the workflows at `.github`'s v2.41.0.
- Tests and CI: the macOS x64 Build and test job runs in two parts; the window tests are served from 127.0.0.1 and print each request still open after 10 s; process tests give real programs three times the measured stop times as their limits, and a stalled install's stop waits for the exit itself; the volume test names the step that outruns its limit and records what holds the disk; the web-views test waits for its allow-mark command.
  The packages are unchanged by these.

## 0.0.9

- When the runtime ends a client's session, it cancels that session's running requests and closes the connection itself if the client hasn't closed it within the close grace period.
- A request's or a handshake's id is at most 256 characters, and `RuntimeClient.connectAsync` refuses a client name longer than 239 characters, so each of its request ids fits.
  Every answer the runtime sends goes through one path: an answer that can't be sent falls back to a failure with the same id, then to one with no id, and then the connection closes.
- On a CI runner, packaging keeps its signing folder in the runner's temporary folder, which the runner empties after each job; elsewhere it stays under the app's `_build/package`.
- A setting's title, description and choice titles in `settings.json` can name a key with a token such as `{key:Mod+Enter}`, which Settings shows in the platform's own form: `Ctrl+Enter` on Windows and Linux, and in words, such as `Cmd+Enter` and `Option+Enter`, on macOS.
  A token that names no key shows as written.
- `PseudoTerminal.readForegroundProcessAsync()` reads the terminal's foreground process group with its leader's program and command line and the terminal program's own, as the new exported `ForegroundProcess`, so a module can tell whether a command has started its program or is still the shell's copy that forked it.
- On macOS, the installer package installs only into `/Applications/<folder>` on the startup disk, and `package:smoke --pkg` checks that; an app running from `/Applications/<folder>` moves a copy of itself in `~/Applications/<folder>` with the same bundle id, at the same version or older, to the Trash.
- On Linux, the app's command answers the command line instead of opening the window: the Debian package links `/usr/bin/<slug>` to the command script in `resources/bin/<slug>`, and `<App>.AppImage --command-line <args>` runs the command line; `package:smoke` checks both with `status --json`.
- The main process starts or attaches to the runtime as soon as the installation's launch barrier passes, without waiting for Electron, the window or the saved placement; the barrier's message boxes still wait for Electron to be ready.
- The main process closes its log, `main.log`, before it exits, so its data folder can be removed right after.
- A main process that loses the runtime while a barrier check is running checks the barrier again, so it quits when another main process closed the installation, even once the runtime is back.
- Closing the window that asks about running work before a restart to update answers Cancel, so the restart is cancelled and a Quit held meanwhile goes on.
- A page call to a web view whose guest a move destroys during the call ends, so the module gets its `End` input and later presses on that view count again.
- A tool failure whose text item isn't a string is answered as a malformed result instead of leaving the call unanswered, and `ToolContent.fromText` refuses a value that isn't a string.
- A page whose component fails to load shows its module's failure card, "Its page could not be loaded.", naming the module, and reports the error once; a shell page that fails to load reports its error and stays empty.
- A dropped tab has the keyboard focus, as after a move with the keyboard or a menu.
- `release-publish`'s release text no longer names the supported targets; it names only the targets a CI run alone accepted.
- `@noldova/ui.components.angular` is pinned at 0.0.17, and the workflows at `.github`'s v2.40.0 (#308).
- Tests and the CI smoke: a timed-out command's record names what it last wrote, and the Linux smoke waits for apt's lock; the build tests keep npm's compile cache out of their temporary folders; the main-process log, silence-report, teardown and ownership-ignored volume tests wait on what they check; and the runtime client tests use the product's default limits except where a test checks one.
  The packages are unchanged by these.

## 0.0.8

- Web Bluetooth is off in every window: the main process adds `WebBluetooth` to `--disable-blink-features` before ready, so a page has no `navigator.bluetooth`, and every web contents cancels a Bluetooth device choice with an empty device id.
  A `<webview>` loses its own Blink and experimental feature settings when it attaches, so a view keeps the window's.
  `@noldova/desktop.electron` exports `IDeviceChooserContents`, and the application host's `on` takes `"web-contents-created"`.
- A release can set its version itself: `release-app.yml` takes `set-version`, false by default; when it is true, each build runs the app's own `npm run set-version -- <version>` before `npm ci` and fails unless the app's `package.json` then holds the version, and `release-check` compares the version only with the earlier releases.
  An app uses it once it locks a `@noldova/desktop.build` that holds this version.
- On macOS and Linux, `build` compiles the POSIX addon against the headers of the Node.js running it, with `--nodedir`, when that Node's folder holds `include/node/common.gypi`, so node-gyp downloads nothing; Windows, and a Node without headers, still download them into `_build/node-gyp`.
- The window actions test answers the window's close request, so a run of it alone leaves no timer open; the packages are unchanged.

## 0.0.7

- `build` installs the packages it builds from their archives together with the versions `package-lock.json` holds at the top of `node_modules` for each peer the lockfile names, each peer the built packages declare, and each installed optional package that names no peers of its own, so a newer release of Angular or of `@noldova/ui.components.angular` no longer stops the install with `ERESOLVE`.
  After each such install it compares `node_modules/.package-lock.json` with `package-lock.json` and fails, naming the package, when the install put a package the lockfile doesn't list or at a version it doesn't hold, or, when the install left no `node_modules/.package-lock.json`, naming that file.
- On macOS, Restart to update installs the update and restarts into it, also for a copy the person can't write, such as one a `.pkg` installed in `/Applications/<folder>`: the handoff finds ShipIt in the system launchd domain, where Squirrel.Mac starts it as root, through `launchctl print system/<bundle id>.ShipIt`, and the update's barrier holds while it runs.
  A failure to read that job other than its absence fails the handoff as unreadable.
  `@noldova/desktop.runtime`'s process table on macOS lists other users' processes, root's included, with their start times.
- Every Debian package holds `resources/package-type` naming its type, so a copy installed from a `.deb` updates through the Debian updater rather than taking the AppImage's; `package:smoke --deb` checks the file.
- A view can name its default group on its side and its place in that group's tab row, `defaultGroup` and `defaultOrder` in `IViewOptions`; a new layout and Reset the layout split a side into those groups, order their tabs across modules and show each group's first tab.
  A saved layout keeps its groups until Reset the layout, and views that name neither open as before.
- `@noldova/desktop.window` takes `@angular/cdk`, `@angular/common`, `@angular/core` and `@angular/platform-browser` at exactly 22.3.0, `@noldova/ui.components.angular` from 0.0.15, and `@noldova/context.core`, `context.exceptions` and `context.json` from 0.0.8, so an app moves its Angular pins to 22.3.0 and its kit to 0.0.15 or later with this version.

## 0.0.6

- `package`'s check that every built file is the target's architecture accepts, on a Windows target, a bundled program of any machine Windows 11 runs there: x64 and x86 on x64; arm64, x64 and x86 on arm64.
  The app's own files, those at the unpacked folder's root and every `.node` module, stay the target's architecture alone, as every file of a macOS or Linux package does.
  On a Windows target the verified line names the machines Windows runs there and how many files of each the package holds.
- A window shown before its page painted is reported painted, `isPainted` in `status --json`, once its page paints, and the main log records that paint with how long after the window opened.
  `@noldova/desktop.electron`'s `OpenWindow` gains `whenPagePaintedAsync`, which resolves only when the page paints, or `false` once the window closes.

## 0.0.5

- An app can name an install folder, `desktop.product.installFolder` in its `package.json`, such as its publisher's name, and installs inside it beside the other apps that name it; an app that names none installs as before.
  On macOS such an app ships a `.pkg` in place of the disk image, which installs `/Applications/<folder>/<app name>.app`, and a signed one is signed with a Developer ID Installer certificate from the new `MAC_INSTALLER_CERTIFICATE` and `MAC_INSTALLER_CERTIFICATE_PASSWORD` secrets of `package-app.yml` and `release-app.yml`, without which a signed build stops.
  A copy running from `/Applications/<app name>.app` moves itself into the folder once as it starts, and moves the old copy to the Trash.
  On Windows it installs in `%LOCALAPPDATA%\Programs\<folder>\<app name>`, with its Start menu entry in a `<folder>` folder; an update moves an install from the old default, `Programs\<slug>`, and its shortcuts and Path entry with it, while an install placed with `/D` stays.
  The Debian package installs into `/opt/<folder>/<app name>`; the AppImage is unchanged.
- `@noldova/desktop.electron`'s `IMainProcessEnvironment.files` is an `IMainProcessFiles`, `IShownPathFiles` plus `rename` and `readdir`, and `IMainProcessEnvironment` gains `probeProcess`: an app or test double that implements the environment itself adds all three.
- `package-app.yml` takes an optional `artifact-suffix` input, appended to its artifacts' names, so one run can call it twice; left empty, the names are unchanged.
- A call to a web view whose page is still binding waits for the page within its own timeout, rather than failing at once as `Unavailable`, and calls that waited go out in the order they came.
  A navigation that reaches a web view while its page binds is the only one that loads, so the page no longer loads twice.
- `package-app.yml`'s Linux smoke keeps the virtual display's own output in a file, and uploads it as `virtual-display-log-<platform>-<architecture>-<attempt>` when the smoke fails.
- `package-app.yml`'s AppImage smoke on a self-hosted runner requires Chromium's sandbox; on a GitHub-hosted runner it decides as before.
- `@noldova/desktop.window.app` takes `@noldova/ui.components.angular` 0.0.12.
- The workflows call the organization's shared workflows at v2.39.0.

## 0.0.4

- An app's ARM64 package built on an x64 runner, as a release builds Linux and Windows ARM64 by default, ships its company packages bound to ARM64, which `npm ci` leaves out on the runner.
  `package-app.yml`'s "Build the app" step, after the app's `prepare` command, packs each company package of the app's lockfile that the install left out and whose `os`, `cpu` and, on Linux, `libc` fit the target into the runner's temporary folder, and packaging takes it from there only when its SHA-512 matches `package-lock.json`.
  The stage installs for the target's `--os`, `--cpu` and, on Linux, `--libc`, lists each shipped package bound to a platform as an optional dependency, and fails naming any package it left out.
  A target's failed package job no longer cancels the others, and electron-builder's tool cache is kept per runner architecture.
- `package-app.yml` and the build's first install run `npm ci` once more when a download stalls after its response started, which npm doesn't retry.
- `package-app.yml`'s Debian smoke runs `apt-get update` only when the package needs a dependency that isn't installed; on a self-hosted runner, which has no root, it skips the Debian package's smoke and installs or removes nothing.
- A shortcut pressed in a web view whose command is disabled reaches the page.
- A document tab no longer carries the accent underline: `IDocumentOptions.underline` and `IDocumentUpdate.underline` are ignored and deprecated, and go at the next minor version.
- `package-app.yml` and `release-app.yml` call the organization's shared workflows at v2.37.0.

## 0.0.3

- An app's release files are named `<Product>-<version>-<platform>-<arch>.<ext>`, such as `Sample App-1.2.3-windows-x64.exe`, so releases' files kept side by side never share a name; the update information, `latest-<platform>-<arch>.yml`, keeps its name.
  A link to a release's file by a fixed name, such as `releases/latest/download/<Product>-windows-x64.exe`, no longer finds it: link to the release page, or to a redirect that reads the version from the update information.
  A copy installed before this version looks for its package under the fixed name, so it can't update to a release made with this version: it needs one reinstall from a download, and updates by itself after that.
  An update whose information names a version that isn't semver is refused as invalid information.
- `@noldova/desktop.electron`'s `FeedSource` constructor takes an optional sixth argument, `formatReleasedFile`, which names the package of a version, and `packageFile` is the package's name without a version; `FeedSource.create` keeps its signature and names the versioned package.
  `IUpdater` and `FeedUpdater` drop `packagePath` for `formatPackagePath(version)`, and `downloadAsync(version, onProgress)` takes the version the last check found.
- A release builds Linux and Windows ARM64 by default, on the x64 runners, and doesn't start them; a caller that empties an ARM64 input leaves that target out.
  `package` checks that every Mach-O, PE and ELF file it built is the target's architecture alone, and fails naming the first that isn't.
  The build refuses to compile addons for a processor other than the machine's; such a target takes them from `RELEASE_ADDONS`, and the build reads its target architecture from `NOLDOVA_DESKTOP_ARCHITECTURE` when set.
  A GitHub-hosted macOS x64 release job runs the package's start check; a self-hosted one still skips it.
- `release-app.yml` can build an app from another repository's public source and publish it into a third repository under its own tag prefix, through the new inputs `source-repository`, `signing-environment`, `publish-environment`, `release-repository` and `release-tag-prefix`; left at their defaults, they keep the earlier behaviour.
- Packaging ships an app's own `@noldova/*` or `@noldova-com/*` package locked as a `file:` archive directly in the `_packages` folder of the app's folder or of a folder above it, inside the same repository and under the name `npm pack` gives it, checking its SHA-512 when the lockfile holds an `integrity`.
  It refuses an archive outside the repository or reached through a link, and any other locked `file:` entry or linked folder, with a message that names it.
- Packaging accepts an app whose top-level overrides name a package it ships, which npm refused before as `EOVERRIDE`.
- A view can add the places it shows to Back and Forward with `IWindowPartContext.recordPlace`, hear Back or Forward reach one with `onPlaceShown`, and take one out with `forgetPlace`; `FakeWindowPartContext` stands in for them and adds `raisePlaceShown`.
- A view or document shown in a view dialog closes that dialog with `IWindowPartContext.closeDialog(name, instance?)`; the call does nothing while it shows in a tab, and `FakeWindowPartContext` records it.
  An app or test double that implements `IWindowPartContext` itself adds `recordPlace`, `forgetPlace`, `onPlaceShown` and `closeDialog`.
- `IDocumentOptions.activate` set to false opens a document without making it active or moving the focus.
- `WindowPartTokens.activeDocument` is a signal for whether a window part's page is the window's active document.
- `@noldova/desktop.window` exports and declares `RuntimeRequestException`, whose `code` and `details` say why a request failed, `FileNotOpenedException`, which `openFileAsync` rejects with, and `FileNotShownException`, which `showInFolderAsync` rejects with.
- A search answer can say its count is capped, with `SearchAnswer`'s third argument `isCapped`, and the search palette shows that count with a "+", as in "1000+".
- A module declares its commands' and documents' former names in `contributes.formerNames`, so a key binding or a saved tab under a former name carries over to the renamed command or document.
- A pane's declared key wins in its own views over the app's shortcuts; `webViews.json` gains `loadingKeys`, keys that reach the pane only while the view's page loads; and F6 and Shift+F6 move the focus through the window's regions.
- A web view raises a `Favicon` event to the window part with the page's icon as a PNG data URL of at most 64 by 64 pixels, or null.
  `@noldova/desktop.electron`'s `IWebViewSession` gains a required `readIconAsync(url, byteLimit, signal)`: an app that implements `IWebViewSession` itself adds it.
- A `NewWindowRequested` web view event holds `disposition`: `background-tab`, `foreground-tab` or `new-window`, as the engine gives the request.
  Within 0.0.x the protocol also accepts an event without it, and `IWindowOpenDetails` gains an optional `disposition`.
- Web views refuse the app's own endpoint ports on a loopback address, even when an allowed origin names them; the protocol adds `desktop.webViewBlockedPorts`, `desktop.readWebViewBlockedPorts` and `desktop.webViewPortsBlocked`.
- A web view's page that navigates its own top frame elsewhere than its view allows, including to `about:srcdoc`, raises `NavigationRefused`, which a misread of the engine's event had dropped.
  `@noldova/desktop.electron`'s `IWebViewContents` now gives a `will-frame-navigate` listener one `IFrameNavigation`, in place of `(event, url, isMainFrame)`, and gains `on` overloads for `did-start-navigation`, with an `IWindowNavigation`, and `page-favicon-updated`, with the icons' addresses: an app that implements `IWebViewContents` itself changes its `will-frame-navigate` listener and adds the two overloads.
- A runtime part marks the span an agent controls a web view with `IRuntimeWebViews.setControlledAsync(id, isControlled)`, and a controlled view behind another tab keeps painting, under the shown tab, so the agent's clicks and keys reach the pages it loads there; the protocol adds `WebViewAction.SetControlled` and the window's `Controlled` event.
  An app that implements `IRuntimeWebViews` itself adds `setControlledAsync`.
- A web view moved to another group restores its kept page in its new place even when its old page is still being torn down.
- On Linux only the app's own main process, running the app's program on its own `app.asar`, connects as `ShellClients.mainProcess`, as on macOS and Windows; `IMainProcessCheck` has an optional `accept(socket)`.
- On macOS a private folder on a volume mounted with ownership ignored is refused with a `FolderNotPrivateException` naming the volume.
  `@noldova/desktop.runtime`'s `MacFolderProtector` takes the POSIX addon, a `NativeAddon<IPosixProcessAddon>`, as its required second argument, before the optional user: an app that constructs `MacFolderProtector` itself passes it.
- The runtime's and the main process's log lines no longer block their process on the disk.
  `@noldova/desktop.electron`'s `IMainProcessLog` gains a required `flush()`, which writes the waiting lines at once before the process quits: an app that implements `IMainProcessLog` itself adds it.
- The runtime answers a client's handshake that arrived within the handshake time even when the runtime was busy past it, instead of closing the connection.
- A choice row shows the checked row's own icon when it has one.
- A document a running part opens while the window reconnects to the runtime opens in front.
- An update that folded its check into an ended update's check learns at once that the barrier is gone.
- `package:smoke` also checks for the start log's removal every half second, instead of waiting until its launch limit when the watch misses it.
- The module-range check refuses a module whose `noldovaDesktop` range starts at a version other than the exact Noldova Desktop version its root `package.json` pins; when it can't download a package it names npm's reason, and a failing run names the `@noldova` packages it tested off the lock.

## 0.0.2

- A window part reads which dock holds one of its view's tabs with `IWindowPartContext.viewDockOf(name, instance?)`, a signal of `DockSide.Bottom`, `DockSide.Left`, `DockSide.Right`, or `null` outside a dock or while the tab isn't open.
  It follows the tab as it moves, opens and closes, and a hidden dock keeps its side.
  The testing package's fake context answers it like `keyOf`.
- `@noldova/desktop.window`'s peer on `@noldova/desktop.protocol` is a range up to the next minor, `>=0.0.2 <0.1.0` for this version, instead of the exact version, so an app may install any protocol of the same minor beside the window.
- A tab's content stays in the page, hidden and inert, while another tab of its group shows, so a module's web view behind another tab keeps its page and the runtime part's calls on it reach it.
- A tab moved to another group, a dock or a dialog binds its web view's page again, so the runtime part's calls on it answer as before the move, and the page keeps its form values and scroll position, since the new page restores the old one's history instead of loading its address.
- `@noldova/desktop.electron` adds what that move uses: `WebViewHistory`, `IWebViewContents.readHistory`, `restoreHistoryAsync` and `executeJavaScriptInIsolatedWorld`, the optional `claim` and `attached` arguments of `IWebViewEngine.watchAttach`, and `IIpcEvent.returnValue`.
  An app that implements `IWebViewContents` itself adds the three members.
- A call a module sends through a web view's relay that focuses an element of the page, such as a press, `DOM.focus` or `Runtime.evaluate`, still reaches the page, and the person keeps their focus.
  The host owns focus emulation, so the relay refuses `Emulation.setFocusEmulationEnabled` with a `WebViewFailureException` of kind `NotAllowed`, and the testing package's fake does the same.
  A `WebViewFailure` of a kind other than `Protocol` may now carry the host's message naming the rule the call broke, never a code.
- An open command search lists the commands that arrive or become enabled while it is open, such as at the end of the window's start, without the person typing again.
- The runtime launcher's wait for the runtime's discovery file also wakes when the folder's entries change and its watch didn't report it, instead of waiting until its limit.
- `@noldova/desktop.build`'s package smoke waits for the launcher's start log as an event on the file itself, not by polling or through a watch on its folder, which can miss a removal on macOS.
- `@noldova/desktop.build`'s package command builds a macOS target once more when dmgbuild can't detach its disk image, instead of failing the package.
- `@noldova/desktop.build`'s module catalog accepts a range for a module's peer on any of the organization's packages, `@noldova/` or `@noldova-com/`, when the installed version is inside it.
  On a package other than Noldova Desktop's, context's and the kit's, the range must end at the first version refused after its lowest one: the next minor below 1.0.0, the next major from 1.0.0.
- The declarations of `@noldova/desktop.build`, `@noldova/desktop.cli`, `@noldova/desktop.electron` and `@noldova/desktop.runtime` reference Node.js's types, so a project compiles against them without naming `@types/node` in its `types`.
  Each package names `@types/node` `>=26.6.6 <27.0.0` as an optional peer.
- Noldova Desktop builds and tests on Node.js 26.13.1 with npm 11.20.0.
  What an app's program runs still runs on the Node.js that Electron embeds, 24.22.0 in Electron 44.9.1, and calls only what that Node.js has.
- The packages are published through npm's trusted publishing, with provenance, so the release stores no token.

## 0.0.1

- The first published version of Noldova Desktop's packages, `@noldova/desktop.protocol`, `@noldova/desktop.runtime`, `@noldova/desktop.electron`, `@noldova/desktop.window`, `@noldova/desktop.cli` and `@noldova/desktop.build`, which together host an app's modules in a runtime, a main process, a window and a command line, as [documents/ARCHITECTURE.md](documents/ARCHITECTURE.md) says.

### Moving from the earlier packages

Apps and modules built on the earlier `@noldova-com/desktop-*` packages change these when they move to 0.0.1:

- Import from `@noldova/desktop.window`, `@noldova/desktop.electron` and the other `@noldova/desktop.*` names in place of `@noldova-com/desktop-*`.
- Rename the app's `tsconfig.base.json` to `tsconfig-base.json`, which the build now reads.
- A web view is now a `<webview>` element of the window's page ([documents/WEB-VIEWS.md](documents/WEB-VIEWS.md#the-window-bridge)):
  - `IWebViewHandle.setBounds(bounds)` is gone: call `handle.mount(host)` once with the pane's element, which the view then fills, give that element a position such as `position: relative`, and drop the code that measured it.
  - `IWebViewHandle.cover()` is gone with the still images: a module's menus and Noldova Desktop's own lie over the live view, so drop the cover and its release.
  - `IWebViewBounds` is gone with `setBounds`.
  - `openLayerAsync` now always returns a layer, on Linux under Wayland too, and rejects with the closed error when the view closes while the component loads: drop the `null` branch and any in-page mark used in its place.
- `IWebViewFound` has `isTimedOut`: a search the engine doesn't finish within 10 seconds returns it as `true`, with no matches; tell the person the search timed out rather than that nothing matched.
  It also has `isEnded`: a search that a navigation, a crash or a newer search ended before the engine finished returns it as `true`, with no matches; tell the person the search stopped.
