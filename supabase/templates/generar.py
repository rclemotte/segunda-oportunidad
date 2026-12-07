"""Genera las plantillas de email de Supabase Auth con la marca Pasamanos.

Uso:  python3 supabase/templates/generar.py
Escribe un .html por plantilla en esta carpeta y asuntos.md con el asunto de cada una.
Las variables {{ .Algo }} son de Supabase (Go templates): no las cambies.
"""
from pathlib import Path

# El dominio .vercel.app sigue funcionando aunque cambie el dominio principal
BASE_IMG = "https://segunda-oportunidad-blue.vercel.app/marca"
VIOLETA = "#470A7F"
VIOLETA_2 = "#6B01C5"
LILA = "#A677F9"
LIMA = "#D9FF00"
LAVANDA = "#F4EFFA"
CARBON = "#2B2B2B"
GRIS = "#6B6478"
FUENTE = "'Manrope','Segoe UI',Roboto,Helvetica,Arial,sans-serif"


def boton(url: str, texto: str) -> str:
    return f"""
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:28px auto 8px">
  <tr><td align="center" bgcolor="{VIOLETA_2}" style="border-radius:999px;background:{VIOLETA_2}">
    <a href="{url}" target="_blank" style="display:inline-block;padding:15px 34px;font-family:{FUENTE};font-size:16px;font-weight:800;color:#FFFFFF;text-decoration:none;border-radius:999px">{texto}</a>
  </td></tr>
</table>
<p style="margin:18px 0 0;font-family:{FUENTE};font-size:12px;line-height:18px;color:{GRIS};text-align:center">
  ¿El botón no funciona? Copiá y pegá este link en tu navegador:<br>
  <a href="{url}" style="color:{VIOLETA_2};word-break:break-all">{url}</a>
</p>"""


def codigo(token: str) -> str:
    return f"""
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:26px auto 6px">
  <tr><td align="center" style="background:{LAVANDA};border:2px dashed {LILA};border-radius:14px;padding:16px 30px;font-family:'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:{VIOLETA}">{token}</td></tr>
</table>"""


def p(texto: str) -> str:
    return f'<p style="margin:0 0 14px;font-family:{FUENTE};font-size:16px;line-height:25px;color:{CARBON}">{texto}</p>'


def aviso(texto: str) -> str:
    return f"""
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:26px">
  <tr><td style="background:{LAVANDA};border-left:4px solid {LILA};border-radius:8px;padding:12px 16px;font-family:{FUENTE};font-size:13px;line-height:20px;color:{GRIS}">{texto}</td></tr>
</table>"""


def layout(preheader: str, etiqueta: str, titulo: str, cuerpo: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>{titulo}</title>
<!--[if mso]><style>table,td,a,p{{font-family:Arial,sans-serif!important}}</style><![endif]-->
</head>
<body style="margin:0;padding:0;background:{LAVANDA};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">{preheader}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{LAVANDA}" style="background:{LAVANDA}">
<tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
    <!-- Logo -->
    <tr><td align="center" style="padding:6px 0 22px">
      <a href="{{{{ .SiteURL }}}}" target="_blank"><img src="{BASE_IMG}/logo.png" width="200" height="42" alt="pasamanos" style="display:block;border:0;width:200px;height:auto"></a>
    </td></tr>
    <!-- Tarjeta -->
    <tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;border-radius:20px;overflow:hidden;box-shadow:0 6px 24px rgba(71,10,127,.10)">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr><td height="6" style="height:6px;line-height:6px;font-size:0;background:{VIOLETA_2};background-image:linear-gradient(90deg,{VIOLETA} 0%,{VIOLETA_2} 55%,{LILA} 80%,{LIMA} 100%)">&nbsp;</td></tr>
        <tr><td style="padding:34px 36px 36px">
          <p style="margin:0 0 10px;font-family:{FUENTE};font-size:12px;font-weight:800;letter-spacing:1.6px;text-transform:uppercase;color:{VIOLETA_2}">{etiqueta}</p>
          <h1 style="margin:0 0 18px;font-family:{FUENTE};font-size:26px;line-height:32px;font-weight:800;color:{VIOLETA}">{titulo}</h1>
          {cuerpo}
        </td></tr>
      </table>
    </td></tr>
    <!-- Pie -->
    <tr><td style="padding:26px 10px 6px" align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>
        <td bgcolor="{VIOLETA}" style="background:{VIOLETA};border-radius:999px;padding:8px 18px;font-family:{FUENTE};font-size:13px;font-weight:700;color:#FFFFFF">
          Comprar. Vender. <span style="color:{LIMA}">Encontrar nuevas oportunidades.</span>
        </td>
      </tr></table>
      <p style="margin:16px 0 4px;font-family:{FUENTE};font-size:12px;line-height:19px;color:{GRIS}">
        <a href="{{{{ .SiteURL }}}}" style="color:{VIOLETA_2};font-weight:700;text-decoration:none">pasamanos.com.py</a>
        &nbsp;·&nbsp; Ropa, calzado y más, con entrega en todo Paraguay
      </p>
      <p style="margin:0;font-family:{FUENTE};font-size:11px;line-height:17px;color:#9A93A6">
        Recibiste este email porque se usó tu dirección en Pasamanos.<br>Es un mensaje automático: no hace falta que respondas.
      </p>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>
"""


def link(tipo: str) -> str:
    return "{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=" + tipo


PLANTILLAS = [
    # archivo, nombre en Supabase, asunto, preheader, etiqueta, título, cuerpo
    ("confirmar-registro", "Confirm sign up", "Activá tu cuenta de Pasamanos",
     "Un toque más y ya podés comprar y vender en Pasamanos.",
     "Bienvenida", "¡Ya casi estás en Pasamanos!",
     p("Hola, gracias por registrarte. Para activar tu cuenta confirmá que este email es tuyo:")
     + boton(link("email"), "Activar mi cuenta")
     + aviso("Si no creaste una cuenta en Pasamanos, ignorá este email y no pasa nada.")),
    ("invitacion", "Invite user", "Te invitaron a Pasamanos",
     "Tenés una invitación para sumarte a Pasamanos.",
     "Invitación", "Te invitaron a Pasamanos",
     p("Alguien del equipo de Pasamanos te invitó a crear tu cuenta. Aceptá la invitación para empezar:")
     + boton(link("invite"), "Aceptar invitación")
     + aviso("Si no esperabas esta invitación, podés ignorar este email.")),
    ("enlace-magico", "Magic link", "Tu link para ingresar a Pasamanos",
     "Ingresá a Pasamanos con un toque, sin contraseña.",
     "Ingreso", "Tu link para ingresar",
     p("Tocá el botón para entrar a tu cuenta de Pasamanos. El link vence en una hora y sirve una sola vez.")
     + boton(link("magiclink"), "Ingresar a Pasamanos")
     + aviso("Si no pediste ingresar, ignorá este email: tu cuenta sigue segura.")),
    ("cambio-email", "Change email address", "Confirmá tu nuevo email en Pasamanos",
     "Confirmá el cambio de email de tu cuenta Pasamanos.",
     "Tu cuenta", "Confirmá tu nuevo email",
     p("Pediste cambiar el email de tu cuenta de <strong>{{ .Email }}</strong> a <strong>{{ .NewEmail }}</strong>.")
     + p("Para terminar, confirmá el cambio:")
     + boton(link("email_change"), "Confirmar nuevo email")
     + aviso("Si no pediste este cambio, no toques el botón y escribinos: alguien podría estar intentando entrar a tu cuenta.")),
    ("recuperar-contrasena", "Reset password", "Creá tu nueva contraseña de Pasamanos",
     "Usá este link para crear una nueva contraseña.",
     "Contraseña", "Creá tu nueva contraseña",
     p("Recibimos un pedido para cambiar la contraseña de tu cuenta <strong>{{ .Email }}</strong>.")
     + p("Tocá el botón y elegí una nueva. El link vence en una hora y sirve una sola vez.")
     + boton(link("recovery"), "Crear nueva contraseña")
     + aviso("Si no lo pediste vos, ignorá este email: tu contraseña actual sigue funcionando.")),
    ("reautenticacion", "Reauthentication", "Tu código de verificación de Pasamanos",
     "Tu código para confirmar que sos vos.",
     "Verificación", "Confirmá que sos vos",
     p("Para seguir con lo que estabas haciendo en Pasamanos, ingresá este código:")
     + codigo("{{ .Token }}")
     + aviso("No compartas este código con nadie. Nadie de Pasamanos te lo va a pedir.")),
    # Avisos de seguridad (Supabase → Authentication → Emails → Security notifications)
    ("aviso-contrasena-cambiada", "Password changed", "Tu contraseña de Pasamanos se cambió",
     "Te avisamos que la contraseña de tu cuenta cambió.",
     "Seguridad", "Cambiaste tu contraseña",
     p("Te avisamos que la contraseña de tu cuenta <strong>{{ .Email }}</strong> se acaba de cambiar.")
     + p("Si fuiste vos, no tenés que hacer nada.")
     + aviso("¿No fuiste vos? Entrá a Pasamanos, tocá <em>¿Olvidaste tu contraseña?</em> para crear una nueva y escribinos.")),
    ("aviso-email-cambiado", "Email address changed", "El email de tu cuenta Pasamanos cambió",
     "Te avisamos que el email de tu cuenta cambió.",
     "Seguridad", "Cambió el email de tu cuenta",
     p("El email de tu cuenta de Pasamanos pasó de <strong>{{ .OldEmail }}</strong> a <strong>{{ .Email }}</strong>.")
     + p("Si fuiste vos, no tenés que hacer nada.")
     + aviso("¿No fuiste vos? Escribinos cuanto antes para proteger tu cuenta.")),
]


def main() -> None:
    aqui = Path(__file__).parent
    filas = ["# Asuntos de los emails\n", "| Plantilla en Supabase | Archivo | Asunto |", "|---|---|---|"]
    for archivo, nombre, asunto, pre, etiqueta, titulo, cuerpo in PLANTILLAS:
        (aqui / f"{archivo}.html").write_text(layout(pre, etiqueta, titulo, cuerpo), encoding="utf-8")
        filas.append(f"| {nombre} | `{archivo}.html` | {asunto} |")
    (aqui / "asuntos.md").write_text("\n".join(filas) + "\n", encoding="utf-8")
    print(f"{len(PLANTILLAS)} plantillas generadas")


if __name__ == "__main__":
    main()
