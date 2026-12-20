param([string]$Target)
$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root "启动幕格.cmd"
$icon = Join-Path $root "assets\muge.ico"
if (-not (Test-Path $exe)) { Write-Output "找不到 启动幕格.cmd，请在完整的发布文件夹里运行本脚本。"; exit 1 }
if (-not $Target) { $Target = [Environment]::GetFolderPath("Desktop") }
New-Item -ItemType Directory -Force $Target | Out-Null
$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut((Join-Path $Target "幕格编辑器.lnk"))
$lnk.TargetPath = $exe
$lnk.WorkingDirectory = $root
$lnk.Description = "幕格 · 扎啤医院剧情编辑器"
if (Test-Path $icon) { $lnk.IconLocation = $icon }
$lnk.Save()
Write-Output ("shortcut: {0}" -f (Join-Path $Target "幕格编辑器.lnk"))
