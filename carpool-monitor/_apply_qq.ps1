$ErrorActionPreference = 'Stop'
$cfgPath = Join-Path $PSScriptRoot 'config.json'
if (-not (Test-Path $cfgPath)) {
    $ex = Join-Path $PSScriptRoot 'config.example.json'
    if (Test-Path $ex) { Copy-Item $ex $cfgPath }
}

$cur = ''
try {
    $c0 = Get-Content -Raw -Encoding UTF8 $cfgPath | ConvertFrom-Json
    $cur = [string]$c0.target_qq
} catch {}

Write-Host ""
if ($cur) { Write-Host "当前接收消息的 QQ：$cur" }
$qq = (Read-Host '请输入接收消息的 QQ 号（纯数字，直接回车取消）').Trim()
if (-not $qq) { Write-Host '已取消，没改'; Read-Host '按回车关闭'; exit 0 }
if ($qq -notmatch '^\d{5,12}$') { Write-Host 'QQ 号格式不对，只能是 5-12 位数字'; Read-Host '按回车关闭'; exit 1 }

$c = Get-Content -Raw -Encoding UTF8 $cfgPath | ConvertFrom-Json
$c.target_qq = [int64]$qq
$json = $c | ConvertTo-Json
[IO.File]::WriteAllText($cfgPath, $json, (New-Object Text.UTF8Encoding($false)))
Write-Host "已保存：接收 QQ = $qq"

$procs = Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'python*' -and $_.CommandLine -match 'carpool_monitor' }
if ($procs) {
    $procs | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 1
    $py = (Get-Command python -ErrorAction SilentlyContinue).Source
    if (-not $py) { $py = (Get-Command py -ErrorAction SilentlyContinue).Source }
    if ($py) {
        Start-Process -FilePath $py -ArgumentList ('"' + (Join-Path $PSScriptRoot 'carpool_monitor.py') + '"') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden
        Write-Host '监控已自动重启，新 QQ 立即生效'
    } else {
        Write-Host '没找到 Python，手动重启监控生效'
    }
} else {
    Write-Host '监控没在运行，下次启动生效'
}
Read-Host '按回车关闭'
