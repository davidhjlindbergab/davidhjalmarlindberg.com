; Ordna's installer for Windows: for the person installing it only (no administrator needed), into
; %LOCALAPPDATA%\Programs\Ordna, with a Start menu entry and an uninstaller in Settings, Apps.
; Built by windows/build.py: makensis -DVERSION -DVERSION4 -DAPP -DOUT -DSIZE_KB installer.nsi
Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
RequestExecutionLevel user

Name "Ordna"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Ordna"
BrandingText "Ordna ${VERSION}"

!include "MUI2.nsh"
!define MUI_ICON "Ordna.ico"
!define MUI_UNICON "Ordna.ico"
!define MUI_WELCOMEPAGE_TITLE "Ordna ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "Ordna files what lands in your Downloads and on your Desktop where it belongs, asks when it is unsure, and can put back every move.$\r$\n$\r$\nIt is installed for you only, and needs no administrator. It works in full for 7 days; then add a licence key in Ordna's Settings."
!define MUI_FINISHPAGE_TITLE "Ordna is installed"
!define MUI_FINISHPAGE_TEXT "Ordna is in the Start menu. While it runs, its octopus sits in the notification area of the taskbar, by the clock."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Ordna.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Start Ordna"
!define MUI_ABORTWARNING

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "licence.txt"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

VIProductVersion "${VERSION4}"
VIAddVersionKey "ProductName" "Ordna"
VIAddVersionKey "CompanyName" "David HJ Lindberg AB"
VIAddVersionKey "FileDescription" "Ordna installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "© 2026 David HJ Lindberg AB"

!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ordna"

Section "Ordna"
  ; an Ordna that is running lets go of its files first; nothing is lost, it picks up where it was
  IfFileExists "$INSTDIR\Ordna.exe" 0 +2
    ExecWait '"$INSTDIR\Ordna.exe" --quit'
  ; only Ordna's own folders are replaced, so no old file is left behind; your files and settings are elsewhere
  RMDir /r "$INSTDIR\engine"
  RMDir /r "$INSTDIR\python"
  SetOutPath "$INSTDIR"
  File /r "${APP}\*"
  CreateShortcut "$SMPROGRAMS\Ordna.lnk" "$INSTDIR\Ordna.exe" "" "$INSTDIR\Ordna.exe" 0 SW_SHOWNORMAL "" "Files what lands in Downloads and on the Desktop where it belongs"
  WriteUninstaller "$INSTDIR\Uninstall Ordna.exe"
  WriteRegStr HKCU "${UNINST}" "DisplayName" "Ordna"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "Publisher" "David HJ Lindberg AB"
  WriteRegStr HKCU "${UNINST}" "URLInfoAbout" "https://davidhjalmarlindberg.com/ordna/"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\Ordna.exe"
  WriteRegStr HKCU "${UNINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Uninstall Ordna.exe"'
  WriteRegStr HKCU "${UNINST}" "QuietUninstallString" '"$INSTDIR\Uninstall Ordna.exe" /S'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
  WriteRegDWORD HKCU "${UNINST}" "EstimatedSize" ${SIZE_KB}
SectionEnd

Section "Uninstall"
  ExecWait '"$INSTDIR\Ordna.exe" --quit'
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Ordna"
  Delete "$SMPROGRAMS\Ordna.lnk"
  ; Ordna's program only: your files, your library and Ordna's notes (AppData\Local\Ordna) stay
  RMDir /r "$INSTDIR\engine"
  RMDir /r "$INSTDIR\python"
  Delete "$INSTDIR\Ordna.exe"
  Delete "$INSTDIR\Ordna.ico"
  Delete "$INSTDIR\tray.ico"
  Delete "$INSTDIR\Read me.txt"
  Delete "$INSTDIR\Uninstall Ordna.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINST}"
SectionEnd
