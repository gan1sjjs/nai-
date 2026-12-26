@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "config.json" if exist "config.example.json" copy /y "config.example.json" "config.json" >nul
echo === 拼车监控 一键安装 ===
where python >nul 2>nul
if errorlevel 1 (
  echo 没找到 Python，请先装 Python 3 并勾 Add python.exe to PATH
  pause
  exit /b 1
)
python -m pip install --upgrade websockets
where node >nul 2>nul
if errorlevel 1 (
  echo 没找到 Node.js，QQ桥需要 Node.js 22.13 或更高版本
  pause
  exit /b 1
)
node -v
if not exist "edge-profile" mkdir "edge-profile"
echo.
echo 安装完成。接下来：
echo 1. 双击 设置接收QQ.bat，填接收消息的 QQ 号
echo 2. 双击 启动QQ桥.bat，在 http://localhost:5099 接入 QQ
echo 3. 双击 启动拼车监控.bat，在弹出的浏览器窗口登录 Discord
pause
