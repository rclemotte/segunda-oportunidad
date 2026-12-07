# Emails de Pasamanos (Supabase Auth)

Plantillas HTML con la marca para los emails que manda Supabase: activar cuenta, recuperar contraseña,
link de ingreso, cambio de email, invitación, código de verificación y los avisos de seguridad.

- Cada `.html` se pega en **Supabase → Authentication → Emails** (pestaña *Templates* o *Security notifications*).
- El asunto de cada una está en [`asuntos.md`](asuntos.md).
- Para cambiar textos o colores: editá `generar.py` y corré `python3 supabase/templates/generar.py`.
- No cambies las variables `{{ .Algo }}`: las completa Supabase.
- Los links usan `{{ .SiteURL }}/auth/callback?token_hash=…&type=…`, así funcionan aunque el email se abra
  en otro celular o navegador. Por eso el **Site URL** de Supabase tiene que ser el dominio vigente.
- El logo se carga desde `https://segunda-oportunidad-blue.vercel.app/marca/logo.png` (sigue andando aunque cambie el dominio).

Para que salgan desde `@pasamanos.com.py` y no caigan en spam hace falta un SMTP propio (Resend): ver la guía
`guia-emails-resend-supabase.md` (archivos del proyecto, carpeta `emails-pasamanos/`).
