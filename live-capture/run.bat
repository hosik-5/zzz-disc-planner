@echo off
cd /d "%~dp0"
set "PY=py"
if exist "%~dp0python\python.exe" set "PY=%~dp0python\python.exe"
"%PY%" -I -X utf8 update.py
"%PY%" -I -X utf8 zzz_live_capture.py %*
