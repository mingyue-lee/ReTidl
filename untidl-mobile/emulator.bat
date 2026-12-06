@echo off
rem Opens the "ReTidl_Pixel" Android emulator (it lives on D: because C: is almost full).
set "ANDROID_AVD_HOME=D:\Android\avd"
cd /d "%LOCALAPPDATA%\Android\Sdk\emulator"
start "ReTidl emulator" emulator.exe -avd ReTidl_Pixel -no-metrics
