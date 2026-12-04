@echo off
setlocal DisableDelayedExpansion
start "" python.exe "%~dp0tools\hearth_monitor.py" gui
