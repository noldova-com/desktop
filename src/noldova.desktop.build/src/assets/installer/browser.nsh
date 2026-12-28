; Copyright (c) Noldova. Licensed under the license in the root LICENSE file.
!define BROWSER_CLIENT "Software\Clients\StartMenuInternet\${APP_ID}"
!define BROWSER_CLASS "Software\Classes\${APP_ID}.URL"
!define BROWSER_FILE_CLASS "Software\Classes\${APP_ID}.HTML"

!macro registerBrowserFile EXTENSION
  WriteRegStr HKCU "${BROWSER_CLIENT}\Capabilities\FileAssociations" "${EXTENSION}" "${APP_ID}.HTML"
  WriteRegStr HKCU "Software\Classes\${EXTENSION}\OpenWithProgids" "${APP_ID}.HTML" ""
!macroend

!macro registerBrowser
  WriteRegStr HKCU "${BROWSER_CLASS}" "" "${PRODUCT_NAME} URL"
  WriteRegStr HKCU "${BROWSER_CLASS}" "URL Protocol" ""
  WriteRegStr HKCU "${BROWSER_CLASS}\DefaultIcon" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr HKCU "${BROWSER_CLASS}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --open-web-link -- "%1"'
  WriteRegStr HKCU "${BROWSER_CLIENT}" "" "${PRODUCT_NAME}"
  WriteRegStr HKCU "${BROWSER_CLIENT}\DefaultIcon" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr HKCU "${BROWSER_CLIENT}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
  WriteRegStr HKCU "${BROWSER_CLIENT}\Capabilities" "ApplicationName" "${PRODUCT_NAME}"
  WriteRegStr HKCU "${BROWSER_CLIENT}\Capabilities" "ApplicationDescription" "${PRODUCT_NAME}"
  WriteRegStr HKCU "${BROWSER_CLIENT}\Capabilities" "ApplicationIcon" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr HKCU "${BROWSER_CLIENT}\Capabilities\URLAssociations" "http" "${APP_ID}.URL"
  WriteRegStr HKCU "${BROWSER_CLIENT}\Capabilities\URLAssociations" "https" "${APP_ID}.URL"
  WriteRegStr HKCU "${BROWSER_FILE_CLASS}" "" "${PRODUCT_NAME} HTML Document"
  WriteRegStr HKCU "${BROWSER_FILE_CLASS}\DefaultIcon" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr HKCU "${BROWSER_FILE_CLASS}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --open-web-link -- "%1"'
  !insertmacro registerBrowserFile ".html"
  !insertmacro registerBrowserFile ".htm"
  !insertmacro registerBrowserFile ".xhtml"
  WriteRegStr HKCU "Software\RegisteredApplications" "${APP_ID}" "${BROWSER_CLIENT}\Capabilities"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro unregisterBrowser
  Push $R0
  ReadRegStr $R0 HKCU "${BROWSER_CLIENT}\shell\open\command" ""
  ${If} $R0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
    DeleteRegValue HKCU "Software\RegisteredApplications" "${APP_ID}"
    DeleteRegKey HKCU "${BROWSER_CLIENT}"
    DeleteRegKey HKCU "${BROWSER_CLASS}"
    DeleteRegKey HKCU "${BROWSER_FILE_CLASS}"
    DeleteRegValue HKCU "Software\Classes\.html\OpenWithProgids" "${APP_ID}.HTML"
    DeleteRegValue HKCU "Software\Classes\.htm\OpenWithProgids" "${APP_ID}.HTML"
    DeleteRegValue HKCU "Software\Classes\.xhtml\OpenWithProgids" "${APP_ID}.HTML"
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ${EndIf}
  Pop $R0
!macroend

!include "${__FILEDIR__}\installer.nsh"
