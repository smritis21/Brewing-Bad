@echo off
rem Rebuild the data folder from the assignment ZIP.
rem Drag the ZIP onto this file, or run:  "Convert runs.bat" "C:\path\to\Agentic_LLM_Assignment_4_Final_Nov2026.zip"
cd /d "%~dp0"
if "%~1"=="" (
  echo Drag the assignment ZIP onto this file, or pass its path as the first argument.
  pause
  exit /b 1
)
where python >nul 2>nul
if errorlevel 1 (
  echo Python was not found. Install it from https://www.python.org/downloads/ and tick "Add python.exe to PATH".
  pause
  exit /b 1
)
python converter\convert_runs.py "%~1"
pause
