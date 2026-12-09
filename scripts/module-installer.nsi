Unicode true

!ifndef MODULE_ID
  !error "MODULE_ID is required"
!endif
!ifndef MODULE_TITLE
  !error "MODULE_TITLE is required"
!endif
!ifndef MODULE_REG
  !error "MODULE_REG is required"
!endif
!ifndef OUT_FILE
  !error "OUT_FILE is required"
!endif
!ifndef MAIN_EXE
  !error "MAIN_EXE is required"
!endif
!ifndef ICON_FILE
  !error "ICON_FILE is required"
!endif
!ifndef SUITE_ICON_FILE
  !error "SUITE_ICON_FILE is required"
!endif
!ifndef ROOT_DIR
  !error "ROOT_DIR is required"
!endif

!define SHARED_DIR "$LOCALAPPDATA\Programs\CreativeCR\Tyhco"
!define MODULES_REG "Software\CreativeCR\Tyhco\InstalledModules"
!define UNINSTALL_REG "Software\Microsoft\Windows\CurrentVersion\Uninstall\CreativeCR.Tyhco.${MODULE_REG}"
!define MODULE_ICON "$INSTDIR\icons\${MODULE_ID}.ico"
!define SUITE_ICON "$INSTDIR\icons\tyhco.ico"
!define SUITE_SHORTCUT "Tyhco - Suite Completa"
!define MODULE_UNINSTALLER "$INSTDIR\Desinstalar-${MODULE_ID}.exe"

Name "${MODULE_TITLE}"
OutFile "${OUT_FILE}"
InstallDir "${SHARED_DIR}"
Icon "${ICON_FILE}"
UninstallIcon "${ICON_FILE}"
!define MUI_ICON "${ICON_FILE}"
!define MUI_UNICON "${ICON_FILE}"
BrandingText "CreativeCR · Tyhco"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!include "MUI2.nsh"

!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Instalar ${MODULE_TITLE}"
!define MUI_WELCOMEPAGE_TEXT "Este asistente instalará ${MODULE_TITLE} como programa independiente. Los demás módulos de Tyhco permanecerán ocultos hasta que instales sus accesos individuales.$\r$\n$\r$\nTyhco usa una instalación compartida: todos los programas ocupan el mismo motor local para evitar duplicar archivos."
!define MUI_DIRECTORYPAGE_TEXT_TOP "Tyhco instalará ${MODULE_TITLE} en la carpeta compartida de la suite. Puedes instalar los demás módulos después; cuando estén los cinco, Tyhco creará automáticamente el acceso de la Suite Completa."
!define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "Instalación de ${MODULE_TITLE} completada"
!define MUI_INSTFILESPAGE_FINISHHEADER_SUBTEXT "El acceso independiente ya está disponible en el Menú Inicio y en el Escritorio."
!define MUI_FINISHPAGE_TITLE "${MODULE_TITLE} está listo"
!define MUI_FINISHPAGE_TEXT "La instalación de ${MODULE_TITLE} finalizó correctamente."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Tyhco.exe"
!define MUI_FINISHPAGE_RUN_PARAMETERS "--standalone-module ${MODULE_ID}"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir ${MODULE_TITLE}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Spanish"

Function RefreshSuiteShortcut
  StrCpy $0 "0"
  ReadRegStr $1 HKCU "${MODULES_REG}" "yiguirro"
  StrCmp $1 "1" 0 done
  ReadRegStr $1 HKCU "${MODULES_REG}" "hormiga"
  StrCmp $1 "1" 0 done
  ReadRegStr $1 HKCU "${MODULES_REG}" "tucan"
  StrCmp $1 "1" 0 done
  ReadRegStr $1 HKCU "${MODULES_REG}" "colibri"
  StrCmp $1 "1" 0 done
  ReadRegStr $1 HKCU "${MODULES_REG}" "board"
  StrCmp $1 "1" 0 done
  StrCpy $0 "1"
done:
  StrCmp $0 "1" 0 finish
    CreateDirectory "$SMPROGRAMS\CreativeCR"
    CreateShortcut "$SMPROGRAMS\CreativeCR\${SUITE_SHORTCUT}.lnk" "$INSTDIR\Tyhco.exe" "" "${SUITE_ICON}" 0 SW_SHOWNORMAL "" "Tyhco — Suite Completa" "$INSTDIR"
    CreateShortcut "$DESKTOP\${SUITE_SHORTCUT}.lnk" "$INSTDIR\Tyhco.exe" "" "${SUITE_ICON}" 0 SW_SHOWNORMAL "" "Tyhco — Suite Completa" "$INSTDIR"
finish:
FunctionEnd

Section "Instalar ${MODULE_TITLE}" SEC01
  SetOutPath "$INSTDIR"
  File /oname=Tyhco.exe "${MAIN_EXE}"
  File "${ROOT_DIR}\LICENSE-MIT"
  File "${ROOT_DIR}\LICENSE-APACHE"
  File "${ROOT_DIR}\NOTICE"
  File "${ROOT_DIR}\ATTRIBUTION.md"

  SetOutPath "$INSTDIR\icons"
  File /oname=${MODULE_ID}.ico "${ICON_FILE}"
  File /oname=tyhco.ico "${SUITE_ICON_FILE}"

  SetOutPath "$INSTDIR"
  WriteUninstaller "${MODULE_UNINSTALLER}"
  WriteRegStr HKCU "${MODULES_REG}" "${MODULE_ID}" "1"

  CreateDirectory "$SMPROGRAMS\CreativeCR"
  CreateShortcut "$SMPROGRAMS\CreativeCR\${MODULE_TITLE}.lnk" "$INSTDIR\Tyhco.exe" "--standalone-module ${MODULE_ID}" "${MODULE_ICON}" 0 SW_SHOWNORMAL "" "${MODULE_TITLE}" "$INSTDIR"
  CreateShortcut "$DESKTOP\${MODULE_TITLE}.lnk" "$INSTDIR\Tyhco.exe" "--standalone-module ${MODULE_ID}" "${MODULE_ICON}" 0 SW_SHOWNORMAL "" "${MODULE_TITLE}" "$INSTDIR"

  WriteRegStr HKCU "${UNINSTALL_REG}" "DisplayName" "${MODULE_TITLE}"
  WriteRegStr HKCU "${UNINSTALL_REG}" "Publisher" "CreativeCR"
  WriteRegStr HKCU "${UNINSTALL_REG}" "DisplayVersion" "0.1.0"
  WriteRegStr HKCU "${UNINSTALL_REG}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_REG}" "DisplayIcon" "${MODULE_ICON}"
  WriteRegStr HKCU "${UNINSTALL_REG}" "UninstallString" "${MODULE_UNINSTALLER}"
  WriteRegDWORD HKCU "${UNINSTALL_REG}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_REG}" "NoRepair" 1

  Call RefreshSuiteShortcut
SectionEnd

Function un.CheckRemainingModules
  StrCpy $0 "0"
  ReadRegStr $1 HKCU "${MODULES_REG}" "yiguirro"
  StrCmp $1 "1" found
  ReadRegStr $1 HKCU "${MODULES_REG}" "hormiga"
  StrCmp $1 "1" found
  ReadRegStr $1 HKCU "${MODULES_REG}" "tucan"
  StrCmp $1 "1" found
  ReadRegStr $1 HKCU "${MODULES_REG}" "colibri"
  StrCmp $1 "1" found
  ReadRegStr $1 HKCU "${MODULES_REG}" "board"
  StrCmp $1 "1" found
  Goto done
found:
  StrCpy $0 "1"
done:
FunctionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\CreativeCR\${MODULE_TITLE}.lnk"
  Delete "$DESKTOP\${MODULE_TITLE}.lnk"
  Delete "$SMPROGRAMS\CreativeCR\${SUITE_SHORTCUT}.lnk"
  Delete "$DESKTOP\${SUITE_SHORTCUT}.lnk"

  DeleteRegValue HKCU "${MODULES_REG}" "${MODULE_ID}"
  DeleteRegKey HKCU "${UNINSTALL_REG}"
  Delete "${MODULE_UNINSTALLER}"
  Delete "${MODULE_ICON}"

  Call un.CheckRemainingModules
  StrCmp $0 "1" keep_shared
    Delete "$INSTDIR\Tyhco.exe"
    Delete "$INSTDIR\LICENSE-MIT"
    Delete "$INSTDIR\LICENSE-APACHE"
    Delete "$INSTDIR\NOTICE"
    Delete "$INSTDIR\ATTRIBUTION.md"
    Delete "${SUITE_ICON}"
    RMDir "$INSTDIR\icons"
    RMDir "$INSTDIR"
keep_shared:
SectionEnd
