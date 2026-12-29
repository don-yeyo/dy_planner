# Captura automática de respuestas por Email (Power Automate → DY Planner)

Esta guía explica cómo configurar el flujo de **Power Automate** para que cuando un destinatario externo (o interno) responda un correo enviado por DY Planner con `[DY-XXXX]` en el asunto, la respuesta se agregue automáticamente al historial de novedades de la solicitud o tarea.

## 1. Variables de entorno necesarias en el backend (y Netlify)

- `EMAIL_REPLY_TO_ADDRESS`: casilla de correo monitoreada de Sistemas (ej.: `sistemas@donyeyo.com.ar`). Los correos enviados con destinatarios externos llevan esta dirección en `Reply-To`.
- `EMAIL_INBOUND_WEBHOOK_SECRET`: secreto aleatorio fuerte (mínimo 16 caracteres) que también se configura en la cabecera `X-Webhook-Secret` del flujo de Power Automate.

## 2. Flujo paso a paso en Power Automate

1. Ingresá a [make.powerautomate.com](https://make.powerautomate.com) con la cuenta corporativa de Don Yeyo.
2. Creá un **Flujo de nube automatizado**.
3. **Desencadenador:** *Office 365 Outlook → Cuando llega un correo electrónico nuevo (V3)*.
   - **Carpeta:** `Bandeja de entrada` de la casilla `EMAIL_REPLY_TO_ADDRESS`.
   - **Incluir datos adjuntos:** `Sí`.
   - **Filtro de asunto (opcional):** `[DY-` (o dejalo vacío y filtrá en una condición siguiente si `Asunto` contiene `[DY-`).
4. **Condición (recomendada):** verificar que `Asunto` contenga `[` y `]`, y que `De` no sea la misma casilla automática para evitar bucles.
5. **Acción:** *HTTP* (POST):
   - **URI:** `https://dy-planner.netlify.app/api/webhooks/email-reply`
   - **Método:** `POST`
   - **Encabezados:**
     - `Content-Type`: `application/json`
     - `X-Webhook-Secret`: `<MISMO_VALOR_DE_EMAIL_INBOUND_WEBHOOK_SECRET>`
   - **Cuerpo (JSON):**
     ```json
     {
       "from_email": "@{triggerOutputs()?['body/from']}",
       "from_name": "",
       "subject": "@{triggerOutputs()?['body/subject']}",
       "body_text": "@{triggerOutputs()?['body/bodyPreview']}",
       "body_html": "@{triggerOutputs()?['body/body']}",
       "message_id": "@{triggerOutputs()?['body/internetMessageId']}",
       "attachments": []
     }
     ```
     *(Opcional: para reenviar adjuntos, armá un array con `Aplicar a cada uno` → `Agregar a variable de matriz` usando `{ "filename": name, "content_type": contentType, "content_base64": contentBytes }`.)*

## 3. Esquema JSON de referencia

```json
{
  "type": "object",
  "required": ["from_email"],
  "properties": {
    "from_email": { "type": "string" },
    "from_name": { "type": "string" },
    "subject": { "type": "string" },
    "codigo": { "type": "string" },
    "body_text": { "type": "string" },
    "body_html": { "type": "string" },
    "message_id": { "type": "string" },
    "in_reply_to": { "type": "string" },
    "attachments": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["filename", "content_base64"],
        "properties": {
          "filename": { "type": "string" },
          "content_type": { "type": "string" },
          "content_base64": { "type": "string" }
        }
      }
    }
  }
}
```

## 4. Qué hace el backend automáticamente

1. Verifica `X-Webhook-Secret` con comparación en tiempo constante (`timingSafeEqual`).
2. Extrae el código (`DY-XXXX` o `SOL-YYYY-XXXX`) desde `codigo` o `subject`.
3. Limpia el texto citado de respuestas anteriores (`El ... escribió:`, `On ... wrote:`, `De: ...`, líneas `>`) y sanitiza HTML.
4. Si el remitente no existe en `usuarios`, lo registra como contacto externo (`es_externo = 1`, rol `solicitante`).
5. Inserta la respuesta como novedad pública (`mensaje_usuario`) encadenada en la solicitud o tarea, valida/guarda adjuntos seguros y notifica al responsable asignado vía push.
