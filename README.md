# Previa del sorteo en vivo · Rifa solidaria por Osvaldo Terán

Página previa al live del sorteo: cuenta atrás, link al live, los 7 premios y el formulario para pedir números por WhatsApp (se cierra cuando empieza el live).

Es un sitio estático (HTML, CSS y JS, sin build) pensado para Vercel.

## Cambiar la hora o el link del live

Edita `config.json` y súbelo. Las páginas abiertas lo leen cada 15 segundos y se actualizan solas, sin recargar.

```json
{
  "liveAt": "2026-12-16T21:00:00-03:00",
  "platform": "zoom",
  "liveUrl": "https://zoom.us/j/…",
  "meetingId": "123 4567 8901",
  "passcode": "…",
  "ended": false,
  "notice": ""
}
```

| Campo | Qué hace |
| --- | --- |
| `liveAt` | Fecha y hora del live (hora de Chile, deja el `-03:00`). Mueve la cuenta atrás y el cierre del formulario. |
| `platform` | `zoom`, `facebook`, `instagram`, `tiktok` o `youtube`. Cambia el texto del botón. |
| `liveUrl` | Link del live. Si está vacío se muestra "El link del live aparecerá aquí". |
| `meetingId` | (Zoom, opcional) ID de la reunión, se muestra bajo el botón. |
| `passcode` | (Zoom, opcional) Código de acceso, se muestra bajo el botón. |
| `ended` | `true` cuando termine: muestra "Sorteo finalizado" y el botón pasa a "Ver la grabación". |
| `notice` | Aviso opcional en una franja roja arriba de la página. |

## Actualización automática

Si cambia `index.html`, `styles.css` o `app.js` (un nuevo deploy), la página lo detecta y se recarga sola.
