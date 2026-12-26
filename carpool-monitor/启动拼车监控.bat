@echo off
chcp 65001 >nul
set "MON=%~dp0"
set "BROWSER="
set "BNAME="
for %%P in (
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
  "%LocalAppData%\Google\Chrome\Application\chrome.exe"
) do if not defined BROWSER if exist %%P (set "BROWSER=%%~P" & set "BNAME=Chrome")
if defined BROWSER goto launch

set "BROWSER=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not exist "%BROWSER%" set "BROWSER=C:\Program Files\Microsoft\Edge\Application\msedge.exe"
if not exist "%BROWSER%" goto nobrowser
set "BNAME=Edge"
goto launch

:launch
if /i "%BNAME%"=="Chrome" (
  start "" "%BROWSER%" --remote-debugging-port=9222 --remote-allow-origins=* --user-data-dir="%MON%chrome-profile" --no-first-run --no-default-browser-check "https://nai.pkppkq.bond/discord"
) else (
  start "" "%BROWSER%" --remote-debugging-port=9222 --remote-allow-origins=* --user-data-dir="%MON%edge-profile" --no-first-run --disable-features=msEdgeOnRamp "https://nai.pkppkq.bond/discord"
)
timeout /t 5 >nul
where python >nul 2>nul
if %errorlevel%==0 (
  start "" python "%MON%carpool_monitor.py"
  start "" python "%MON%_keepawake.py"
) else (
  start "" py "%MON%carpool_monitor.py"
  start "" py "%MON%_keepawake.py"
)
echo 拼车监控已启动（浏览器：%BNAME%）：首次要在弹出的窗口登录 Discord；config.json 先填 onebot 地址/token/目标QQ
timeout /t 3 >nul
goto :eof

:nobrowser
echo 没找到 Chrome 也没找到 Edge，请先装一个。
timeout /t 5 >nul
