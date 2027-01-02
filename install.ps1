# Run in a child scope so the caller's preferences and variables stay intact.
& {
    $ErrorActionPreference = 'Stop'
    $node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
    if ([int](& $node -p "process.versions.node.split('.')[0]") -lt 22) {
        throw 'Escalated requires Node.js 22+.'
    }

    # A fixed commit keeps the file behind the digest unchanged. Update both with installer/pin.mjs.
    $url = 'https://raw.githubusercontent.com/escalated-dev/escalated/7daeaccc554d50ab1d713829425d555a7e000d80/installer/escalated.mjs'
    $expected = 'ecf8661a6930997581affd0d45cd8997ce94ef410d4df65c3400483186515589'
    $file = Join-Path ([IO.Path]::GetTempPath()) ("escalated-" + [guid]::NewGuid() + ".mjs")
    try {
        Invoke-WebRequest -Uri $url -UseBasicParsing -OutFile $file
        $sha = [Security.Cryptography.SHA256]::Create()
        try {
            $hash = $sha.ComputeHash([IO.File]::ReadAllBytes($file))
        }
        finally {
            $sha.Dispose()
        }
        if ([BitConverter]::ToString($hash).Replace('-', '') -ne $expected) {
            throw 'Escalated installer checksum mismatch. Download the launcher again.'
        }
        & $node $file @args
        if ($LASTEXITCODE -ne 0) { throw 'Escalated installer stopped with an error.' }
    }
    finally {
        if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
    }
} @args
