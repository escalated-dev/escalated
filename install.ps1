# Run in a child scope so the caller's preferences and variables stay intact.
& {
    $ErrorActionPreference = 'Stop'
    $node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
    if ([int](& $node -p "process.versions.node.split('.')[0]") -lt 22) {
        throw 'Escalated requires Node.js 22+.'
    }

    $url = 'https://raw.githubusercontent.com/escalated-dev/escalated/main/installer/escalated.mjs'
    $expected = '43872346d6b8d46a39fb2386201db0c221be474f641ed56927f5ce3b738ceae1'
    $file = Join-Path ([IO.Path]::GetTempPath()) ("escalated-" + [guid]::NewGuid() + ".mjs")
    try {
        Invoke-WebRequest -Uri $url -UseBasicParsing -OutFile $file
        if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $expected) {
            throw 'Escalated installer checksum mismatch. Download the launcher again.'
        }
        & $node $file @args
        if ($LASTEXITCODE -ne 0) { throw 'Escalated installer stopped with an error.' }
    }
    finally {
        if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
    }
} @args
