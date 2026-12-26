@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { (($_.Name -eq 'msedge.exe' -or $_.Name -eq 'chrome.exe') -and $_.CommandLine -match 'edge-profile|chrome-profile') -or ($_.Name -like 'python*' -and $_.CommandLine -match 'carpool_monitor\.py|_keepawake\.py') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo 拼车监控已关闭
timeout /t 2 >nul
