Add-Type -AssemblyName System.Drawing

$outputDir = Join-Path $PSScriptRoot '..\public'
New-Item -ItemType Directory -Path $outputDir -Force | Out-Null

foreach ($size in @(180, 192, 512)) {
    $bitmap = [System.Drawing.Bitmap]::new($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.Clear([System.Drawing.ColorTranslator]::FromHtml('#E8EFFF'))

    $blue = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#6685E8'))
    $white = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
    $mint = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#53BEA1'))

    $graphics.FillRectangle($blue, [int]($size * .2), [int]($size * .15), [int]($size * .6), [int]($size * .7))
    $graphics.FillRectangle($white, [int]($size * .28), [int]($size * .25), [int]($size * .44), [int]($size * .09))
    $graphics.FillRectangle($white, [int]($size * .28), [int]($size * .41), [int]($size * .29), [int]($size * .08))
    $graphics.FillEllipse($mint, [int]($size * .5), [int]($size * .55), [int]($size * .22), [int]($size * .22))

    $filename = if ($size -eq 180) { 'apple-touch-icon.png' } else { "icon-$size.png" }
    $bitmap.Save((Join-Path $outputDir $filename), [System.Drawing.Imaging.ImageFormat]::Png)
    if ($size -eq 512) {
        $bitmap.Save((Join-Path $outputDir 'icon-maskable-512.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    }

    $mint.Dispose()
    $white.Dispose()
    $blue.Dispose()
    $graphics.Dispose()
    $bitmap.Dispose()
}
