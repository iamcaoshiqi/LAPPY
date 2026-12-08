!macro checkDesktopLapplandProcess PROCESS_NAME LABEL_ID
  retry_${LABEL_ID}:
  ${nsProcess::FindProcess} "${PROCESS_NAME}" $0
  ${if} $0 != 0
    Goto done_${LABEL_ID}
  ${endif}

  ; Never force-kill by executable name: another app may share the name,
  ; and Lappy may still be saving preferences or reminders.
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "请先从系统托盘退出正在运行的 Lappy，再点击“重试”继续安装。" /SD IDCANCEL IDRETRY retry_${LABEL_ID} IDCANCEL 0
  Quit

  done_${LABEL_ID}:
!macroend

!macro customCheckAppRunning
  !insertmacro checkDesktopLapplandProcess "Lappy.exe" lappy
  !insertmacro checkDesktopLapplandProcess "Desktop Lappland.exe" current
  !insertmacro checkDesktopLapplandProcess "desktop-lappland.exe" legacy
!macroend
