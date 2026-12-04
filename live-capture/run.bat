@echo off
cd /d "%~dp0"
py -I -X utf8 update.py
py -I -X utf8 zzz_live_capture.py %*
