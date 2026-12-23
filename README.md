# Pasamanos

Marketplace web de ropa, calzado y accesorios nuevos, de outlet, liquidación y segunda mano en Paraguay. *Comprar. Vender. Encontrar nuevas oportunidades.*

> Antes se llamaba *Segunda Oportunidad*: el repo, el proyecto de Supabase/Vercel y el dominio `segundaoportunidad.com.py` conservan ese nombre por ahora.

- **Compradores**: exploran por categoría/talle/estado/precio, arman un carrito con prendas de uno o varios vendedores, eligen la entrega (delivery, encomienda o retiro en punto) y pagan **por transferencia** adjuntando el comprobante.
- **Vendedores**: se registran (datos, foto de cédula, cuenta de cobro: todo privado), publican en dos minutos desde el celular y ven al instante cuánto reciben después de la comisión. Cobran cuando el comprador recibe la prenda.
- **Admin**: valida transferencias, aprueba vendedores, coordina pedidos y registra las liquidaciones.

Stack: Next.js 14 (App Router) + TypeScript + Tailwind 3 + Supabase (Postgres, Auth, Storage, RLS) + Vercel. Es una PWA: se puede instalar en el celular.

---

## Puesta en marcha (paso a paso)

Necesitás: una cuenta de GitHub (ya está), una de **Supabase** y una de **Vercel**. Las dos son gratis para empezar.

### 1. Crear el proyecto en Supabase

1. Entrá a <https://supabase.com> → **Start your project** → iniciá sesión con GitHub.
2. **New project**: nombre `segunda-oportunidad`, una contraseña fuerte para la base (guardala), región **South America (São Paulo)**.
3. Cuando termine de crearse, andá a **SQL Editor → New query** y ejecutá, **en este orden**, el contenido de cada archivo (copiar, pegar, **Run**):
   1. `supabase/migrations/0001_esquema.sql`
   2. `supabase/migrations/0002_seguridad_y_funciones.sql`
   3. `supabase/migrations/0003_storage.sql`
   4. `supabase/migrations/0004_permisos.sql` (da acceso a la app a las tablas; sin esto nada carga)
   5. `supabase/migrations/0005_vencimiento_publicaciones.sql` (las publicaciones vencen a los 7 días y se republican)
   6. Las siguientes en orden de número (`0006_…`, `0007_…`, `0008_…`, `0009_prueba_suscripcion.sql`, `0010_tipo_prenda_y_filtros.sql`, `0011_planes_negocios.sql`, `0012_punto_de_venta.sql`, `0013_mayoristas.sql`, `0014_planes_normal_premium.sql`, `0016_ofertas.sql`, `0018_origen_y_talles.sql`, `0019_planes_ocasional_habitual_profesional.sql`, `0020_revision_fotos.sql`, `0021_contrato_adhesion.sql`… hasta `0038_multienvios.sql`; la 0022 no existe)

   Cada uno tiene que terminar con *Success. No rows returned*.
4. **Authentication → Sign In / Providers → Email**: dejá activado *Email*. Para las primeras pruebas podés desactivar **Confirm email** (así no hace falta confirmar por correo); activalo antes de abrir al público.
5. **Project Settings → API** (o **Connect**): copiá
   - **Project URL** → va en `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public key** → va en `NEXT_PUBLIC_SUPABASE_ANON_KEY`

   La *service_role key* **no** se usa ni se pone en ningún lado.

### 2. Publicar en Vercel

1. Entrá a <https://vercel.com> → iniciá sesión con GitHub → **Add New… → Project** → importá `rclemotte/segunda-oportunidad`.
2. Framework: Next.js (lo detecta solo). En **Environment Variables** cargá:

   | Variable | Valor |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL de Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public key de Supabase |
   | `NEXT_PUBLIC_SITE_URL` | la URL que te dé Vercel, ej. `https://segunda-oportunidad.vercel.app` |
   | `TRANSFERENCIA_BANCO` | banco de la cuenta de Ángel |
   | `TRANSFERENCIA_TITULAR` | titular de la cuenta |
   | `TRANSFERENCIA_CUENTA` | número de cuenta |
   | `TRANSFERENCIA_DOCUMENTO` | CI o RUC del titular |
   | `TRANSFERENCIA_ALIAS` | alias para transferencias (opcional), ej. el número de cédula |
   | `TRANSFERENCIA_ALIAS_TIPO` | tipo de alias: Cédula de identidad (por defecto), RUC, Celular o Email |
   | `NEXT_PUBLIC_WHATSAPP_SOPORTE` | WhatsApp de soporte, ej. `595981123456` (opcional) |

3. **Deploy**. Cada push a `main` vuelve a publicar solo.
4. Volvé a Supabase → **Authentication → URL Configuration**:
   - **Site URL**: la URL de Vercel.
   - **Redirect URLs**: agregá `https://TU-URL.vercel.app/auth/callback` (y `http://localhost:3000/auth/callback` para desarrollo).
5. (Recomendado) **Authentication → Emails**: pegá las plantillas con la marca de `supabase/templates/`
   (ver su [LEEME](supabase/templates/LEEME.md)). Sus links usan `token_hash`, así funcionan aunque el usuario
   abra el email en otro celular o navegador.

### 3. Crear el primer administrador

1. Registrate en la app con tu email (botón de perfil → *Registrate*).
2. En Supabase → **SQL Editor**, ejecutá (con tu email):

   ```sql
   update public.perfiles set rol = 'admin' where email = 'tu-email@ejemplo.com';
   ```

3. Volvé a entrar a la app: aparece **Admin** en el menú y en *Mi perfil*. Repetí para Ángel.

### 4. Ajustes que se cambian sin tocar código (SQL Editor o Table Editor)

- **Planes** (Ocasional Gs. 0 / 20% · 50 productos (100 en promo hasta el 31/03/2027) · vencen a los 15 días; Habitual Gs. 150.000 / 15% (gratis hasta el 31/03/2027) · 150 productos (200 en promo hasta el 31/03/2027) · 1 destacado · 30 días; Profesional Gs. 300.000 / 10% · sin límite · 3 destacados · 30 días · Mayoristas; por invitación, 3 meses gratis): en la app, **Admin → Planes** (tabla `planes`). Ahí se cambian precio, comisión, cantidad de productos (y la promo con más productos hasta una fecha), destacados, días de cada publicación, quién puede revender y qué incluye cada plan. La comisión de cada venta sale del plan del vendedor.
- **Promoción de comisión** (por ejemplo 10% los primeros 90 días): Admin → Planes → tope de comisión (`ajustes.comision_tope_pct`, 0 = sin tope).
- **Prueba gratis**: 30 días del plan Pro, una vez por tienda (`ajustes.dias_prueba`). Para comercios piloto: Admin → Suscripciones → "Dar Pro" con 60 días.
- **Punto de venta, caja y clientes** (Vender → Punto de venta): ventas del local, Instagram o WhatsApp que cobra el vendedor. Descuentan stock y no pagan comisión. Qué planes lo tienen: Admin → Planes (`planes.punto_venta`).
- **Tarifas de envío** (Gs. 20.000 delivery, Gs. 25.000 encomienda, retiro gratis): tabla `tarifas_envio`. Se cobra un envío por cada vendedor del carrito. Con `activo = false` se oculta una opción.

---

## Cómo circula un pedido

```
Comprador paga por transferencia y adjunta comprobante
  → compra "Validando transferencia", prendas "reservadas" (nadie más las puede comprar)
Admin verifica en la banca web → Aprobar pago
  → prendas "vendidas", pedido "Preparar envío", saldo del vendedor "retenido"
  (Rechazar → las prendas vuelven al catálogo)
Vendedor (o admin) marca "Despachado" con número de guía → "En camino"
Comprador toca "Llegó bien" (o admin marca "Entregado")
  → saldo del vendedor "disponible"
Admin transfiere al vendedor y toca "Registrar transferencia" → saldo "pagado"
```

Una compra con prendas de dos vendedores es **un pago y dos pedidos**, cada uno con su envío y su liquidación.

**Envíos.** Moto Bolt / Uber Envíos (mismo departamento, se le paga al motorista) y **Transportadora** a todo el país (los códigos internos siguen siendo `multienvios_*`): a domicilio o retiro en una de sus sucursales (tabla `sucursales_envio`). El precio de cada opción se cambia en **Admin → Envíos** (tabla `tarifas_envio`). Para la transportadora el checkout pide también quién recibe o retira (nombre, cédula y celular) y, a domicilio, la ubicación en el mapa; Logística los ve en la tarjeta del pedido y van en los mensajes. La transportadora no tiene API: desde /logistica se le pide el retiro y la entrega a domicilio por WhatsApp con el mensaje ya armado, y Logística marca la etapa de la guía (admitida, en tránsito, en sucursal de destino, entregada), que el comprador ve en su compra. Contactos en `src/lib/multienvios.ts`.

## Seguridad y privacidad

- Toda tabla tiene **Row Level Security**. Cédula, WhatsApp y cuenta del vendedor (`vendedores_privado`, `cuentas_cobro`) solo los ven el dueño y los admins. El comprador ve el alias, la ciudad y si está verificado.
- Fotos de cédula y comprobantes van a buckets **privados**; el admin los ve con URLs firmadas de 10 minutos y cada apertura de datos KYC queda en `auditoria`.
- Los cambios de estado que mueven dinero (crear compra, aprobar/rechazar pago, despachar, entregar, cancelar, liquidar) pasan por funciones SQL que validan quién llama. El navegador no puede marcar una prenda como vendida ni aprobarse a sí mismo.
- Un vendedor puede publicar desde el primer momento, pero solo se le liquida cuando un admin aprobó su identidad y su cuenta. Si cambia la cuenta, se vuelve a verificar.
- Las publicaciones no aceptan teléfonos, emails ni links (para que la venta no salga de la plataforma).

## Desarrollo local

```bash
cp .env.example .env.local   # completá con los datos de Supabase
npm install
npm run dev                  # http://localhost:3000
```

Otros comandos: `npm run build`, `npm run lint`, `npm run typecheck`.

## Estructura

```
src/app/                 páginas (App Router): page.tsx + actions.ts + *Form.tsx por pantalla
  buscar/ prenda/[id]/ carrito/ checkout/ favoritos/   compra
  vender/ vender/publicar/ vender/prendas/ vender/datos/ venta
  cuenta/ cuenta/compras/[id]/                          comprador
  admin/ (pagos, pedidos, vendedores, liquidaciones, prendas)
src/components/          Encabezado, BarraInferior, TarjetaPrenda, Logo, ui/*
src/lib/                 supabase (cliente/servidor), format (Gs. y fechas), catalogo, imagen
supabase/migrations/     esquema SQL, RLS y funciones
tailwind.config.ts       tokens de marca (violeta #3A0D66, lima #D9FF00, carbón #2B2B2B)
```

## Pendiente para próximas fases

- **Pagopar** (tarjetas, QR, billeteras) en lugar de la transferencia manual.
- Avisos automáticos por WhatsApp/email (hoy el admin escribe desde el panel con links a WhatsApp).
- Reclamos con fotos, calificaciones, cierre automático de pedidos sin reclamo a las 48 h.
- Carrito y favoritos sincronizados entre dispositivos (hoy se guardan en el navegador).
- Verificación del celular por código.

### Contrato de adhesión

- El texto está en `src/legal/contrato-v1.0.md`. Los datos entre corchetes (`[Completar]`, `[Razón social o titular legal]`) se ven resaltados en la página hasta que se completen.
- Se ve en `/contrato`. Para comprar, ofertar, publicar, registrarse como vendedor, revender o pedir un plan hay que aceptarlo (casilla). Se guarda cuenta, versión, huella SHA-256 del texto, fecha y hora, IP, navegador y sesión (tabla `aceptaciones_contrato`). Cada usuario lo ve y descarga en **Mi cuenta → Contrato**.
- Versión nueva: copiar el `.md` con el número nuevo, cambiar `CONTRATO_VERSION` en `src/legal/contrato.ts` y correr `insert into public.contratos (version) values ('1.1');`. Todos tienen que volver a aceptarla.
