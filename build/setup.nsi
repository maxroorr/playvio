Unicode true
SetCompressor /SOLID lzma
SetCompressorDictSize 64
!include MUI2.nsh
!include FileFunc.nsh
Name "PLAYVIO"
OutFile "../out/PLAYVIO-Setup-${VER}.exe"
InstallDir "$LOCALAPPDATA\Programs\PLAYVIO"
InstallDirRegKey HKCU "Software\NEXORA\PLAYVIO" "Dir"
RequestExecutionLevel user
BrandingText "PLAYVIO by NEXORA LLC"
VIProductVersion "${VER}.0"
VIAddVersionKey ProductName "PLAYVIO"
VIAddVersionKey CompanyName "NEXORA LLC"
VIAddVersionKey FileDescription "PLAYVIO Setup"
VIAddVersionKey FileVersion "${VER}"
VIAddVersionKey LegalCopyright "Copyright 2026 NEXORA LLC"
!define MUI_ICON "../brand\icon.ico"
!define MUI_UNICON "../brand\icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "side.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "side.bmp"
!define MUI_WELCOMEPAGE_TITLE "Install PLAYVIO"
!define MUI_WELCOMEPAGE_TEXT "PLAYVIO plays your videos, music and streams without extra codecs.$\r$\n$\r$\nClose PLAYVIO first if it is open, then click Next."
!define MUI_FINISHPAGE_RUN "$INSTDIR\PLAYVIO.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open PLAYVIO"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE English
!macro Assoc E
  WriteRegStr HKCU "Software\Classes\.${E}\OpenWithProgids" "PLAYVIO.Media" ""
  WriteRegStr HKCU "Software\NEXORA\PLAYVIO\Capabilities\FileAssociations" ".${E}" "PLAYVIO.Media"
!macroend
!macro UnAssoc E
  DeleteRegValue HKCU "Software\Classes\.${E}\OpenWithProgids" "PLAYVIO.Media"
!macroend
!macro All M
  !insertmacro ${M} mkv
  !insertmacro ${M} mp4
  !insertmacro ${M} avi
  !insertmacro ${M} mov
  !insertmacro ${M} wmv
  !insertmacro ${M} flv
  !insertmacro ${M} webm
  !insertmacro ${M} m4v
  !insertmacro ${M} mpg
  !insertmacro ${M} mpeg
  !insertmacro ${M} ts
  !insertmacro ${M} m2ts
  !insertmacro ${M} vob
  !insertmacro ${M} 3gp
  !insertmacro ${M} ogv
  !insertmacro ${M} rmvb
  !insertmacro ${M} mp3
  !insertmacro ${M} flac
  !insertmacro ${M} wav
  !insertmacro ${M} m4a
  !insertmacro ${M} aac
  !insertmacro ${M} ogg
  !insertmacro ${M} opus
  !insertmacro ${M} wma
  !insertmacro ${M} m3u
!macroend
Section
  SetOutPath "$INSTDIR"
  File /r "win/app/*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\PLAYVIO.lnk" "$INSTDIR\PLAYVIO.exe"
  CreateShortcut "$DESKTOP\PLAYVIO.lnk" "$INSTDIR\PLAYVIO.exe"
  WriteRegStr HKCU "Software\NEXORA\PLAYVIO" "Dir" "$INSTDIR"
  WriteRegStr HKCU "Software\Classes\PLAYVIO.Media" "" "PLAYVIO Media File"
  WriteRegStr HKCU "Software\Classes\PLAYVIO.Media\DefaultIcon" "" "$INSTDIR\PLAYVIO.exe,0"
  WriteRegStr HKCU "Software\Classes\PLAYVIO.Media\shell\open\command" "" '"$INSTDIR\PLAYVIO.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\Applications\PLAYVIO.exe\shell\open\command" "" '"$INSTDIR\PLAYVIO.exe" "%1"'
  WriteRegStr HKCU "Software\NEXORA\PLAYVIO\Capabilities" "ApplicationName" "PLAYVIO"
  WriteRegStr HKCU "Software\NEXORA\PLAYVIO\Capabilities" "ApplicationDescription" "Plays videos, music and streams"
  WriteRegStr HKCU "Software\RegisteredApplications" "PLAYVIO" "Software\NEXORA\PLAYVIO\Capabilities"
  !insertmacro All Assoc
  !define U "Software\Microsoft\Windows\CurrentVersion\Uninstall\PLAYVIO"
  WriteRegStr HKCU "${U}" "DisplayName" "PLAYVIO"
  WriteRegStr HKCU "${U}" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "${U}" "Publisher" "NEXORA LLC"
  WriteRegStr HKCU "${U}" "DisplayIcon" "$INSTDIR\PLAYVIO.exe"
  WriteRegStr HKCU "${U}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${U}" "EstimatedSize" $0
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
Section Uninstall
  Delete "$SMPROGRAMS\PLAYVIO.lnk"
  Delete "$DESKTOP\PLAYVIO.lnk"
  RMDir /r "$INSTDIR\locales"
  RMDir /r "$INSTDIR\resources"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\*.dat"
  Delete "$INSTDIR\*.json"
  Delete "$INSTDIR\LICENSE*"
  Delete "$INSTDIR\version"
  Delete "$INSTDIR\PLAYVIO.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  !insertmacro All UnAssoc
  DeleteRegKey HKCU "Software\Classes\PLAYVIO.Media"
  DeleteRegKey HKCU "Software\Classes\Applications\PLAYVIO.exe"
  DeleteRegValue HKCU "Software\RegisteredApplications" "PLAYVIO"
  DeleteRegKey HKCU "Software\NEXORA\PLAYVIO"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PLAYVIO"
SectionEnd
