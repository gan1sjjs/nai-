@echo off
chcp 65001 >nul
cd /d "%~dp0qq桥\SnowLuma"
where node >nul 2>nul
if errorlevel 1 (
  echo 没找到 Node.js，先装 Node.js 22.13 或更高版本
  pause
  exit /b 1
)
start "SnowLuma QQ桥" cmd /k node dist\index.mjs
echo QQ桥启动中：浏览器打开 http://localhost:5099 ，初始密码在启动窗口日志里
timeout /t 3 >nul
