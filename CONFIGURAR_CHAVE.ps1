$ErrorActionPreference = 'Stop'
$host.UI.RawUI.WindowTitle = 'MIA Logo Studio - Configurar API'

function New-SessionSecret {
    $bytes = New-Object byte[] 48
    $rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
    try {
        $rng.GetBytes($bytes)
    }
    finally {
        $rng.Dispose()
    }
    return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

Write-Host ''
Write-Host 'MIA LOGO STUDIO 6.0 - CONFIGURAR CHAVE' -ForegroundColor Cyan
Write-Host ''
$key = (Read-Host 'Cole a chave NOVA da API da OpenAI').Trim()
if ([string]::IsNullOrWhiteSpace($key)) { throw 'Nenhuma chave foi informada.' }
if (-not $key.StartsWith('sk-')) { throw 'A chave precisa comecar com sk-.' }

$envPath = Join-Path $PSScriptRoot '.env'
$values = [ordered]@{
    OPENAI_API_KEY = $key
    OPENAI_TEXT_MODEL = 'gpt-4o-mini'
    OPENAI_IMAGE_MODEL = 'gpt-image-1'
    PORT = '3000'
    ADMIN_EMAIL = 'admin@multixprint.com'
    ADMIN_PASSWORD = 'MIAadmin123!'
    SESSION_SECRET = ''
}

if (Test-Path $envPath) {
    foreach ($line in Get-Content -LiteralPath $envPath) {
        if ($line -match '^([^#=]+)=(.*)$') {
            $name = $matches[1].Trim()
            $value = $matches[2]
            if ($name -ne 'OPENAI_API_KEY' -and $values.Contains($name)) {
                $values[$name] = $value
            }
        }
    }
}

if ([string]::IsNullOrWhiteSpace([string]$values['SESSION_SECRET']) -or $values['SESSION_SECRET'] -eq 'troque-por-uma-frase-secreta-longa') {
    $values['SESSION_SECRET'] = New-SessionSecret
}

$lines = foreach ($item in $values.GetEnumerator()) {
    "$($item.Key)=$($item.Value)"
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllLines($envPath, $lines, $utf8NoBom)

Write-Host ''
Write-Host 'Chave salva com sucesso.' -ForegroundColor Green
Write-Host 'O sistema sera iniciado mesmo se a conta ainda nao tiver saldo.' -ForegroundColor Yellow
