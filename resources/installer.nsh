; Registers Cairn with Windows as a web browser, so it appears in Settings > Apps > Default apps
; and can be chosen for web links. Windows lets only the user make that choice; the app opens
; the page. Written for the current user (HKCU), and removed again on uninstall.

!macro customInstall
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Cairn" "" "Cairn"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Cairn\DefaultIcon" "" "$INSTDIR\Cairn.exe,0"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Cairn\shell\open\command" "" '"$INSTDIR\Cairn.exe"'
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Cairn\Capabilities" "ApplicationName" "Cairn"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Cairn\Capabilities" "ApplicationDescription" "A calm, local-only browser."
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Cairn\Capabilities" "ApplicationIcon" "$INSTDIR\Cairn.exe,0"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Cairn\Capabilities\URLAssociations" "http" "CairnURL"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Cairn\Capabilities\URLAssociations" "https" "CairnURL"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Cairn\Capabilities\StartMenu" "StartMenuInternet" "Cairn"
  WriteRegStr HKCU "Software\RegisteredApplications" "Cairn" "Software\Clients\StartMenuInternet\Cairn\Capabilities"
  WriteRegStr HKCU "Software\Classes\CairnURL" "" "Cairn web address"
  WriteRegStr HKCU "Software\Classes\CairnURL" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\CairnURL\DefaultIcon" "" "$INSTDIR\Cairn.exe,0"
  ; "--" ends Chromium's switches, so a crafted link can never be read as a command-line flag.
  WriteRegStr HKCU "Software\Classes\CairnURL\shell\open\command" "" '"$INSTDIR\Cairn.exe" -- "%1"'
  ; Tell Explorer the associations changed.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Cairn"
  DeleteRegValue HKCU "Software\RegisteredApplications" "Cairn"
  DeleteRegKey HKCU "Software\Classes\CairnURL"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
