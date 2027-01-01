# Rebuild the showcase manifest and thumbnails from the img folder.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$sourceDir = Join-Path $root 'img'
$thumbDir = Join-Path $PSScriptRoot 'photos'
New-Item -ItemType Directory -Path $thumbDir -Force | Out-Null
Add-Type -AssemblyName System.Drawing
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
$params = [System.Drawing.Imaging.EncoderParameters]::new(1)
$params.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality, [long]82)
$hash = [System.Security.Cryptography.SHA256]::Create()
$manifest = @()
try {
  foreach ($file in (Get-ChildItem -LiteralPath $sourceDir -File | Where-Object { $_.Extension -match '^\.(jpg|jpeg|png)$' } | Sort-Object Name)) {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($file.Name)
    $id = ([BitConverter]::ToString($hash.ComputeHash($bytes))).Replace('-','').Substring(0,16).ToLowerInvariant()
    $thumb = Join-Path $thumbDir ($id + '.jpg')
    $src = [System.Drawing.Image]::FromFile($file.FullName)
    try {
      if ($src.PropertyIdList -contains 274) {
        $orientation = [BitConverter]::ToUInt16($src.GetPropertyItem(274).Value,0)
        switch ($orientation) {
          3 { $src.RotateFlip([System.Drawing.RotateFlipType]::Rotate180FlipNone) }
          6 { $src.RotateFlip([System.Drawing.RotateFlipType]::Rotate90FlipNone) }
          8 { $src.RotateFlip([System.Drawing.RotateFlipType]::Rotate270FlipNone) }
        }
      }
      $scale = [Math]::Min(1.0, 800.0 / [Math]::Max($src.Width,$src.Height))
      $width = [Math]::Max(1,[int][Math]::Round($src.Width*$scale))
      $height = [Math]::Max(1,[int][Math]::Round($src.Height*$scale))
      $bmp = [System.Drawing.Bitmap]::new($width,$height)
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      try {
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.DrawImage($src,0,0,$width,$height)
        $bmp.Save($thumb,$codec,$params)
      } finally { $g.Dispose(); $bmp.Dispose() }
    } finally { $src.Dispose() }
    $manifest += [ordered]@{ id=$id; src=('img/' + $file.Name); thumb=('works/photos/' + $id + '.jpg'); name=$file.BaseName }
  }
} finally { $hash.Dispose(); $params.Dispose() }
$json = ConvertTo-Json -InputObject @($manifest) -Depth 4
[System.IO.File]::WriteAllText((Join-Path $PSScriptRoot 'all-photos.js'), ('window.CLUB_WORK_PHOTOS = ' + $json + ';'), [System.Text.UTF8Encoding]::new($false))
Write-Output ("Generated " + $manifest.Count + " photo thumbnails.")
