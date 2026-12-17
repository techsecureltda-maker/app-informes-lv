# Informes Técnicos LV

Aplicación web de **Lucio Vicencio y Cía. Ltda.** para órdenes de visita e informes técnicos.
Next.js 16 (App Router) + Tailwind CSS 4 + Supabase (base de datos, login y archivos) + Resend (correo).

## Cómo funciona

| Rol | Qué hace | Dónde |
|---|---|---|
| **Oficina** | Crea la orden de visita: elige o crea el cliente, el equipo y el contacto, asigna el técnico y registra el correo del cliente. | `/oficina` |
| **Técnico** | Ve en el celular **solo sus visitas pendientes**. Llena el informe en 7 pasos (cliente, equipo, trabajos, pruebas con carga, observaciones, fotos con la cámara y firmas con el dedo; la del cliente es opcional). Al enviar, el informe queda **Pendiente de Aprobación**. | `/tecnico` |
| **Administración (Don Lucio)** | Panel con todos los informes. Abre los pendientes, corrige textos, ve la vista previa del PDF y presiona **Aprobar y Enviar al Cliente**: se asigna el N° correlativo, se genera el PDF oficial en hoja oficio, se guarda en Supabase y se envía por Resend al cliente con copia a la oficina. También puede devolver un informe al técnico con un comentario. | `/admin` |

Estados del informe: `Borrador` → `Pendiente de Aprobación` → (`Devuelto al técnico` → `Pendiente de Aprobación`) → `Enviado al cliente`.
Si el correo falla, el informe queda `Aprobado · envío pendiente` con el error a la vista y se reintenta con el mismo botón.

## Puesta en marcha (paso a paso)

Requisitos: Node.js 20.9 o superior, una cuenta en [supabase.com](https://supabase.com) y otra en [resend.com](https://resend.com).

### 1. Base de datos en Supabase

1. Crea un proyecto en Supabase (la región São Paulo es la más cercana a Chile).
2. Ve a **SQL Editor → New query**, pega **todo** `supabase/migraciones/001_esquema_informes_tecnicos.sql` y presiona **Run**.
3. Nueva query: pega `supabase/migraciones/002_app_web.sql` y **Run**.
   - Esta migración deja el correlativo 2026 en **158**: el primer informe que apruebes será el **159/2026**. Si necesitas otro número, cámbialo en la línea `insert into public.correlativos_informe ... (2026, 158)` antes de ejecutar, o después con:
     `update correlativos_informe set ultimo = 160 where anio = 2026;`
4. Nueva query: pega `supabase/migraciones/003_firmante_y_permisos.sql` y **Run** (permisos del schema y firmante oficial).
5. Nueva query: pega `supabase/migraciones/004_aprobadores_e_historial.sql` y **Run** (historial de acciones de cada informe).
6. Nueva query: pega `supabase/migraciones/005_perfiles_y_reenvio.sql` y **Run** (perfiles de usuario y reenvío de correos).
7. **Authentication → Sign In / Providers → Email**: desactiva *Allow new users to sign up* (los usuarios los crea la administración).

### 2. Primer administrador

1. **Authentication → Users → Add user → Create new user**: tu correo y una contraseña, marca *Auto Confirm User*.
2. En **SQL Editor** ejecuta (con tu correo):

   ```sql
   update public.usuarios
      set perfil = 'superusuario', activo = true, nombre = 'Lucio Vicencio Urrutia',
          cargo = 'GERENTE GENERAL',
          titulo = 'Ingeniero en Automatización y Control Industrial'
    where email = 'TU_CORREO@dominio.cl';
   ```

Desde ahí, los demás usuarios se crean en la app, en **Usuarios**, con su perfil.

### 3. Resend

1. En Resend → **Domains**, agrega y verifica el dominio desde el que saldrán los correos (por ejemplo `luciovicencio.cl`; te pedirá unos registros DNS).
2. **API Keys → Create API Key** con permiso *Sending access*.

### 4. Variables de entorno

```bash
cp .env.local.example .env.local
```

Completa `.env.local` con las claves de Supabase (**Project Settings → API**) y de Resend. `EMAIL_OFICINA` es el o los correos que van en copia.

### 5. Ejecutar

```bash
npm install
npm run dev        # desarrollo: http://localhost:3000
# o en producción:
npm run build && npm start
```

En **Usuarios**, abre a Don Lucio (nombre, cargo GERENTE GENERAL y título) y marca **"Firma todos los informes"**. Luego en **Firma Gerente** carga su firma (dibujada o escaneada). Su nombre y firma salen en todos los PDF, apruebe quien apruebe; quién aprobó queda registrado en el informe.

### Perfiles

| Perfil | Qué puede hacer |
|---|---|
| **Superusuario** | Todo: usuarios, perfiles, firma del Gerente y todo lo de abajo. Es el único que crea o edita usuarios. |
| **Jefe técnico** | Revisa, corrige, devuelve y aprueba informes, reenvía correos, ve todo. No toca usuarios. |
| **Administrativo** | Clientes, órdenes, crea y llena informes, ve informes y reenvía correos. Aprueba solo si tiene **Aprobador de respaldo**. |
| **Oficina** | Clientes, órdenes, crea y llena informes, ve informes. No aprueba ni reenvía. |
| **Técnico** | Sus visitas y sus informes. |

La base de datos también lo exige (no solo la pantalla). Al ejecutar la 005, los usuarios que eran Administración quedan como Superusuario (el firmante, como Jefe técnico); ajusta cada uno en **Usuarios**.

**Reenviar correo:** en un informe ya enviado aparece "Reenviar correo", con los correos editables. Manda el mismo PDF oficial y queda en el historial.

Cada informe tiene un **Historial** (al final de la pantalla de revisión) con quién lo creó, lo envió a aprobación, lo devolvió, corrigió (y qué campos), lo aprobó y lo envió al cliente, con fecha y hora. Lo escribe la base de datos con triggers, así que no se puede saltar ni editar desde la app.

### 6. Publicarla en internet (recomendado: Vercel)

1. Sube esta carpeta a un repositorio privado de GitHub.
2. En [vercel.com](https://vercel.com) → *Add New Project* → elige el repositorio.
3. Copia las mismas variables de `.env.local` en *Environment Variables* (cambia `NEXT_PUBLIC_SITE_URL` por la URL final).
4. *Deploy*. Los técnicos abren esa URL en el celular y la pueden **agregar a la pantalla de inicio**.

## Estructura de carpetas

```
app-informes-lv/
├── .env.local.example          variables de entorno (copiar a .env.local)
├── next.config.ts
├── public/brand/               logo LV y dibujo motor/alternador (de los .doc originales)
├── supabase/migraciones/
│   ├── 001_esquema_informes_tecnicos.sql   esquema aprobado (tablas, RLS, buckets)
│   ├── 002_app_web.sql                     correo en la orden, envío Resend, correlativo al aprobar
│   ├── 003_firmante_y_permisos.sql         GRANTs del schema public + firmante oficial (Gerente)
│   ├── 004_aprobadores_e_historial.sql     Permiso de aprobar + historial de acciones
│   └── 005_perfiles_y_reenvio.sql          Perfiles (superusuario, jefe técnico…) + reenvío
└── src/
    ├── proxy.ts                sesión de Supabase y protección de rutas (antes "middleware")
    ├── app/
    │   ├── login/              ingreso con correo y contraseña
    │   ├── pendiente/          cuenta aún no activada
    │   ├── oficina/            órdenes (lista, nueva, editar), clientes (equipos y contactos), informes
    │   ├── tecnico/            mis visitas + formulario móvil de 7 pasos (fotos y firmas)
    │   ├── admin/              panel de informes, revisión + vista previa + aprobar y enviar,
    │   │                       usuarios, mi firma
    │   ├── api/informes/[id]/pdf/   genera la vista previa o entrega el PDF oficial
    │   └── auth/salir/         cerrar sesión
    ├── components/             encabezado, estados, firma con el dedo, tabla de informes
    └── lib/
        ├── supabase/           clientes de Supabase (navegador, servidor, service role)
        ├── pdf/                PDF oficial LV en hoja oficio (@react-pdf/renderer)
        ├── email.ts            envío con Resend (PDF adjunto, copia a oficina)
        ├── calculos.ts         regla de pruebas con carga
        ├── constantes.ts       tipos de informe, estados, checklist, columnas
        └── auth.ts, datos.ts, formato.ts, types.ts, env.ts
```

## Reglas de negocio incluidas

- **Numeración** `INF. TEC. NNN/AAAA`, correlativa por año. El número se asigna **al aprobar**, no al crear el borrador, para que no queden saltos.
- **Pruebas con carga**: A nominal = kVA × 1,5; el 100 % de la prueba = 80 % del equipo; A esperado por escalón = A100 × %; kW esperado = kVA × 0,8 × %. El técnico ve el valor esperado y una alerta si la corriente se aleja más de ±10 %. Los factores se pueden ajustar y quedan guardados en `mediciones.banco_carga.referencia`.
- **PDF oficial** en hoja **oficio** (21,6 × 33 cm) con el membrete LV (logo, dibujo motor/alternador, pie azul con la dirección), numeración de páginas y tres firmas: técnico, Gerente General y cliente.
- **Seguridad**: todo pasa por las políticas RLS del esquema. Un técnico solo ve sus órdenes e informes y no puede editar un informe después de enviarlo. Fotos, firmas y PDF quedan en buckets privados.

## Supuestos (revisar)

1. "Pendiente de Aprobación" es el estado `en_revision` del esquema; se muestra con ese nombre en toda la app (no se renombró el valor en la base para no romper las funciones del esquema 001).
2. Solo el rol **admin** aprueba y envía (puede haber varios admin, por ejemplo Enrique). El PDF siempre lo firma el usuario marcado como firmante (Don Lucio). **Oficina** ve el estado de los informes y su PDF, pero no aprueba.
3. El correo se envía a los correos del campo "Correo del cliente" de la orden (se puede corregir en la revisión) y en copia a `EMAIL_OFICINA`.
4. La administración puede corregir textos (destinatario, REF, introducción, trabajos, desarrollo, observaciones, notas, recomendaciones, resultado). Mediciones, fotos y firmas se corrigen devolviendo el informe al técnico.
5. El formulario necesita señal para guardar y subir fotos (no hay modo sin conexión). Las fotos se reducen a 1600 px en el celular antes de subir.
6. Los usuarios entran con correo y contraseña que les da la administración. No hay "olvidé mi contraseña" por correo: la administración asigna una nueva en **Usuarios**.
7. En el PDF, la resistencia de aislación se escribe "GOhm" (la fuente estándar del PDF no trae el símbolo Ω).

## Verificado

`npm run build` sin errores (TypeScript y ESLint limpios). Flujo completo probado contra Supabase local con las dos migraciones: oficina crea la orden con cliente y equipo nuevos → técnico llena el formulario en un celular de 390 px, sube 2 fotos y firma → admin corrige un texto, ve la vista previa y aprueba → se asigna el 159/2026, el PDF queda en `informes-pdf` y se llama a Resend con el PDF adjunto (para: cliente, CC: oficina). El envío real por Resend no se probó: se usó un servidor de prueba en su lugar.
