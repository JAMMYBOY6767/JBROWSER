!macro NSIS_HOOK_POSTINSTALL
  ; Register JBrowser as an available choice. Windows owns UserChoice defaults.
  WriteRegStr HKCU "Software\Classes\JBrowser.URL" "" "JBrowser web address"
  WriteRegStr HKCU "Software\Classes\JBrowser.URL" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\JBrowser.URL\DefaultIcon" "" "$INSTDIR\jbrowser.exe,0"
  WriteRegStr HKCU "Software\Classes\JBrowser.URL\shell\open\command" "" "$\"$INSTDIR\jbrowser.exe$\" $\"%1$\""
  WriteRegStr HKCU "Software\Classes\JBrowser.HTML" "" "JBrowser HTML document"
  WriteRegStr HKCU "Software\Classes\JBrowser.HTML\DefaultIcon" "" "$INSTDIR\jbrowser.exe,0"
  WriteRegStr HKCU "Software\Classes\JBrowser.HTML\shell\open\command" "" "$\"$INSTDIR\jbrowser.exe$\" $\"%1$\""
  WriteRegStr HKCU "Software\Classes\Applications\jbrowser.exe\shell\open\command" "" "$\"$INSTDIR\jbrowser.exe$\" $\"%1$\""
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\JBrowser" "" "JBrowser"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\JBrowser\DefaultIcon" "" "$INSTDIR\jbrowser.exe,0"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\JBrowser\shell\open\command" "" "$\"$INSTDIR\jbrowser.exe$\""
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\JBrowser\Capabilities" "ApplicationName" "JBrowser"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\JBrowser\Capabilities" "ApplicationDescription" "A personal browser built around JammyOS"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\JBrowser\Capabilities" "ApplicationIcon" "$INSTDIR\jbrowser.exe,0"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\JBrowser\Capabilities\URLAssociations" "http" "JBrowser.URL"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\JBrowser\Capabilities\URLAssociations" "https" "JBrowser.URL"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\JBrowser\Capabilities\FileAssociations" ".html" "JBrowser.HTML"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\JBrowser\Capabilities\FileAssociations" ".htm" "JBrowser.HTML"
  WriteRegStr HKCU "Software\RegisteredApplications" "JBrowser" "Software\Clients\StartMenuInternet\JBrowser\Capabilities"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegValue HKCU "Software\RegisteredApplications" "JBrowser"
  DeleteRegKey HKCU "Software\Clients\StartMenuInternet\JBrowser"
  DeleteRegKey HKCU "Software\Classes\JBrowser.URL"
  DeleteRegKey HKCU "Software\Classes\JBrowser.HTML"
  DeleteRegKey HKCU "Software\Classes\Applications\jbrowser.exe"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
