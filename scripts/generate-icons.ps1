Add-Type -AssemblyName System.Drawing

function New-RoundedPath([single]$x, [single]$y, [single]$width, [single]$height, [single]$radius) {
    $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $diameter = $radius * 2
    $path.AddArc($x, $y, $diameter, $diameter, 180, 90)
    $path.AddArc($x + $width - $diameter, $y, $diameter, $diameter, 270, 90)
    $path.AddArc($x + $width - $diameter, $y + $height - $diameter, $diameter, $diameter, 0, 90)
    $path.AddArc($x, $y + $height - $diameter, $diameter, $diameter, 90, 90)
    $path.CloseFigure()
    return $path
}

$outputDir = Join-Path $PSScriptRoot '..\public'
New-Item -ItemType Directory -Path $outputDir -Force | Out-Null

foreach ($size in @(180, 192, 512)) {
    $bitmap = [System.Drawing.Bitmap]::new($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

    $background = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
        [System.Drawing.Rectangle]::new(0, 0, $size, $size),
        [System.Drawing.ColorTranslator]::FromHtml('#172347'),
        [System.Drawing.ColorTranslator]::FromHtml('#544493'),
        135
    )
    $graphics.FillRectangle($background, 0, 0, $size, $size)

    $glow = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(18, 255, 255, 255))
    $graphics.FillEllipse($glow, [single]($size * .59), [single](-$size * .17), [single]($size * .61), [single]($size * .61))
    $graphics.FillEllipse($glow, [single](-$size * .36), [single]($size * .61), [single]($size * .62), [single]($size * .62))

    $shadowPath = New-RoundedPath ([single]($size * .29)) ([single]($size * .265)) ([single]($size * .45)) ([single]($size * .5)) ([single]($size * .055))
    $shadow = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(60, 7, 12, 36))
    $graphics.FillPath($shadow, $shadowPath)

    $paperPath = New-RoundedPath ([single]($size * .275)) ([single]($size * .245)) ([single]($size * .45)) ([single]($size * .5)) ([single]($size * .055))
    $paper = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#F8FAFF'))
    $graphics.FillPath($paper, $paperPath)

    $spinePath = New-RoundedPath ([single]($size * .297)) ([single]($size * .268)) ([single]($size * .065)) ([single]($size * .454)) ([single]($size * .019))
    $spine = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#DDE3FB'))
    $graphics.FillPath($spine, $spinePath)

    $ink = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#425178'))
    foreach ($line in @(@(.402, .345, .228), @(.402, .414, .19), @(.402, .483, .13))) {
        $linePath = New-RoundedPath ([single]($size * $line[0])) ([single]($size * $line[1])) ([single]($size * $line[2])) ([single]($size * .023)) ([single]($size * .0115))
        $graphics.FillPath($ink, $linePath)
        $linePath.Dispose()
    }

    $coin = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
        [System.Drawing.Rectangle]::new([int]($size * .47), [int]($size * .55), [int]($size * .21), [int]($size * .21)),
        [System.Drawing.ColorTranslator]::FromHtml('#69D5B5'),
        [System.Drawing.ColorTranslator]::FromHtml('#279A91'),
        135
    )
    $graphics.FillEllipse($coin, [single]($size * .47), [single]($size * .55), [single]($size * .21), [single]($size * .21))
    $symbolFont = [System.Drawing.Font]::new('Segoe UI', [single]($size * .11), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $symbolFormat = [System.Drawing.StringFormat]::new()
    $symbolFormat.Alignment = [System.Drawing.StringAlignment]::Center
    $symbolFormat.LineAlignment = [System.Drawing.StringAlignment]::Center
    $symbolInk = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
    $graphics.DrawString([string][char]0x00A5, $symbolFont, $symbolInk, [System.Drawing.RectangleF]::new([single]($size * .47), [single]($size * .55), [single]($size * .21), [single]($size * .21)), $symbolFormat)

    $filename = if ($size -eq 180) { 'apple-touch-icon.png' } else { "icon-$size.png" }
    $bitmap.Save((Join-Path $outputDir $filename), [System.Drawing.Imaging.ImageFormat]::Png)
    if ($size -eq 512) {
        $bitmap.Save((Join-Path $outputDir 'icon-maskable-512.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    }

    foreach ($resource in @($symbolInk, $symbolFormat, $symbolFont, $coin, $ink, $spine, $spinePath, $paper, $paperPath, $shadow, $shadowPath, $glow, $background, $graphics, $bitmap)) {
        $resource.Dispose()
    }
}
