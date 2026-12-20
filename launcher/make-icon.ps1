Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$dir = Join-Path $root "assets"
$out = Join-Path $dir "muge.ico"
New-Item -ItemType Directory -Force $dir | Out-Null
function New-Frame([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = "AntiAlias"
  $g.Clear([System.Drawing.Color]::Transparent)
  $pad = [Math]::Max(1, [int]($size * 0.055))
  $w = $size - 2 * $pad
  $r = [Math]::Max(2, [int]($size * 0.2))
  $bg = New-Object System.Drawing.Drawing2D.GraphicsPath
  $bg.AddArc($pad, $pad, $r, $r, 180, 90)
  $bg.AddArc($pad + $w - $r, $pad, $r, $r, 270, 90)
  $bg.AddArc($pad + $w - $r, $pad + $w - $r, $r, $r, 0, 90)
  $bg.AddArc($pad, $pad + $w - $r, $r, $r, 90, 90)
  $bg.CloseFigure()
  $green = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 18, 104, 81))
  $g.FillPath($green, $bg)
  $inset = $w * 0.22
  $x0 = $pad + $inset
  $y0 = $pad + $inset
  $side = $w - 2 * $inset
  $line = [Math]::Max(1, [int]($size * 0.045))
  $cell = ($side - 2 * $line) / 3
  $orange = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 131, 45))
  $white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
  $g.FillRectangle($orange, [single]($x0 + $cell + $line), [single]($y0 + $cell + $line), [single]$cell, [single]$cell)
  foreach ($i in 0..2) {
    $o = $x0 + $i * ($cell + $line)
    $g.FillRectangle($white, [single]$o, [single]$y0, [single]$line, [single]$side)
    $g.FillRectangle($white, [single]$x0, [single]($y0 + $i * ($cell + $line)), [single]$side, [single]$line)
  }
  $g.FillRectangle($white, [single]($x0 + $side - $line), [single]$y0, [single]$line, [single]$side)
  $g.FillRectangle($white, [single]$x0, [single]($y0 + $side - $line), [single]$side, [single]$line)
  $g.Dispose()
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  , $ms.ToArray()
}
$sizes = 16, 24, 32, 48, 64, 128, 256
$frames = @()
foreach ($s in $sizes) { $frames += , @($s, (New-Frame $s)) }
$fs = [System.IO.File]::Create($out)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([UInt16]0)
$bw.Write([UInt16]1)
$bw.Write([UInt16]$frames.Count)
$offset = 6 + 16 * $frames.Count
foreach ($f in $frames) {
  $s = $f[0]
  $data = $f[1]
  $dim = if ($s -ge 256) { 0 } else { $s }
  $bw.Write([byte]$dim)
  $bw.Write([byte]$dim)
  $bw.Write([byte]0)
  $bw.Write([byte]0)
  $bw.Write([UInt16]1)
  $bw.Write([UInt16]32)
  $bw.Write([UInt32]$data.Length)
  $bw.Write([UInt32]$offset)
  $offset += $data.Length
}
foreach ($f in $frames) { $bw.Write($f[1]) }
$bw.Close()
$fs.Close()
Write-Output ("icon: {0} ({1} bytes)" -f $out, (Get-Item $out).Length)
