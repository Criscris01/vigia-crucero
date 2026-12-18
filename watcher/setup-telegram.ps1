# Configura los avisos por Telegram para el vigía de precios.
# 1) En Telegram, habla con @BotFather, envía /newbot y copia el token que te da.
# 2) Abre tu bot nuevo en Telegram y envíale cualquier mensaje (por ejemplo "hola").
# 3) Ejecuta este script en PowerShell desde la carpeta del proyecto: .\watcher\setup-telegram.ps1
# El token se pide sin mostrarlo en pantalla y se guarda solo como secreto en GitHub.

$repo = 'Criscris01/vigia-crucero'
$secure = Read-Host 'Pega el token del bot (no se mostrará)' -AsSecureString
$token = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
if (-not $token) { Write-Host 'No se ingresó token.'; exit 1 }

try {
  $updates = Invoke-RestMethod "https://api.telegram.org/bot$token/getUpdates"
} catch {
  Write-Host 'Telegram rechazó el token. Revisa que lo copiaste completo.'; exit 1
}
$chat = $updates.result | ForEach-Object { $_.message.chat } | Where-Object { $_ } | Select-Object -Last 1
if (-not $chat) {
  Write-Host 'No encontré mensajes. Abre tu bot en Telegram, envíale "hola" y vuelve a ejecutar este script.'; exit 1
}
Write-Host "Chat encontrado: $($chat.first_name) (id $($chat.id))"

$token | gh secret set TELEGRAM_BOT_TOKEN --repo $repo
"$($chat.id)" | gh secret set TELEGRAM_CHAT_ID --repo $repo
Write-Host 'Listo: secretos guardados en GitHub. Haz la prueba en Actions → Vigía de precios → Run workflow.'
