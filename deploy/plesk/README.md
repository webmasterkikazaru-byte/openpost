# OpenPost en Plesk sin Docker

Destino: `https://social.wearekikazaru.com`. OpenPost se ejecuta como servicio
de Linux con PostgreSQL y archivos locales. Plesk administra el dominio,
HTTPS y el proxy nginx. El ejecutable incluye la interfaz compilada de este
fork: los cambios locales necesitan una nueva compilación para aparecer.

## Requisitos

- VPS Linux con systemd, acceso SSH y permisos root o sudo.
- PostgreSQL instalado y accesible por `127.0.0.1:5432`.
- FFmpeg y ffprobe disponibles en el PATH del servicio.
- Subdominio apuntando al VPS y certificado HTTPS en Plesk.
- Puerto TCP 18080 bloqueado desde Internet por el firewall del servidor.
  OpenPost escucha en todas las interfaces; el proxy accede por loopback.
  Mantén PostgreSQL privado también. No cambies reglas de SSH ni de Plesk.

## Compilar tu código en GitHub

En tu fork, abre **Actions → Build OpenPost for Plesk (no Docker) → Run workflow**.
Elige la arquitectura del VPS: `uname -m` devuelve `x86_64` para `amd64` o
`aarch64` para `arm64`. Si Actions está deshabilitado, habilita este workflow.
La compilación no requiere claves del VPS y no despliega automáticamente.

Cuando termine, descarga el artefacto de esa ejecución. Contiene un archivo
`.tar.gz` y su checksum. Descomprime el ZIP del artefacto y copia ambos archivos
al VPS. Verifica el checksum antes de extraerlos en un directorio vacío:

```bash
sha256sum -c openpost-plesk-linux-amd64.tar.gz.sha256
mkdir openpost-install
tar -xzf openpost-plesk-linux-amd64.tar.gz -C openpost-install
cd openpost-install
```

Sustituye `amd64` por `arm64` si corresponde. La versión del ejecutable incluye
el commit del fork. Este workflow comprueba la compilación y los contratos del
workflow. Para `amd64`, también arranca el ejecutable contra PostgreSQL nativo
y verifica disponibilidad y revisión. Para `arm64`, el runner solo comprueba la
compilación cruzada. El proxy y las conexiones sociales se validan en el VPS.

## Crear la base de datos

Con una cuenta administradora de PostgreSQL, crea un usuario dedicado y una
base de datos de su propiedad. En una instalación nueva de Debian o Ubuntu:

```bash
sudo -u postgres createuser --pwprompt openpost
sudo -u postgres createdb --owner=openpost openpost
```

Introduce la contraseña en el prompt. Si PostgreSQL lo administra Plesk o
ya existen el usuario y la base, utiliza sus valores existentes. No recrees
ni borres una base que contenga datos. La conexión debe permitir al propietario
crear tablas y ejecutar las migraciones de OpenPost.

## Primera instalación

Ejecuta los comandos siguientes desde el directorio extraído, después de
instalar PostgreSQL, FFmpeg y configurar el firewall:

```bash
id openpost || sudo useradd --system --user-group --home-dir /var/lib/openpost --shell /usr/sbin/nologin openpost
sudo install -d -m 0755 /opt/openpost
sudo install -d -m 0700 /etc/openpost
sudo install -d -o openpost -g openpost -m 0700 /var/lib/openpost /var/lib/openpost/media
sudo install -o root -g root -m 0755 openpost /opt/openpost/openpost
sudo install -o root -g root -m 0600 openpost.env.example /etc/openpost/openpost.env
```

Edita `/etc/openpost/openpost.env` con `sudoedit`. Sustituye los tres valores
`REPLACE_...`: contraseña de la base, secreto JWT y clave de cifrado. Genera
los dos secretos por separado con `openssl rand -hex 32`. Codifica los caracteres
reservados de la contraseña al incluirla en una URL. `sslmode=disable` solo
corresponde a esta conexión local; una base remota necesita su configuración TLS.
No publiques este archivo en GitHub ni lo coloques dentro de `httpdocs`.

```bash
sudo install -o root -g root -m 0644 openpost.service /etc/systemd/system/openpost.service
sudo systemctl daemon-reload
sudo systemctl enable --now openpost
sudo systemctl status openpost --no-pager
curl --fail http://127.0.0.1:18080/api/v1/ready
```

El modo `all` aplica las migraciones y ejecuta la web y los trabajos programados.
Si no arranca, consulta `sudo journalctl -u openpost -n 100 --no-pager`.

## Configurar Plesk

1. Crea el subdominio `social.wearekikazaru.com`, apunta su DNS al VPS y activa
   un certificado HTTPS y la redirección permanente de HTTP a HTTPS.
2. Desactiva **PHP support** para este subdominio.
3. En **Apache & nginx Settings**, desactiva **Proxy mode** y
   **Serve static files directly by nginx**. Aplica el cambio antes de añadir
   un bloque `location /`, para evitar una ubicación duplicada.
4. Pega el contenido de `nginx.conf` en **Additional nginx directives** de ese
   subdominio. Plesk ya proporciona el bloque `server` y los certificados.
   No sobrescribas el `nginx.conf` global ni el de otros dominios.
5. Comprueba `https://social.wearekikazaru.com/api/v1/ready`, abre la aplicación,
   crea el primer administrador y guarda un borrador. Comprueba que la cookie
   de sesión tenga el atributo `Secure` y que el puerto 18080 no sea público.
6. Cambia `OPENPOST_DISABLE_REGISTRATIONS=true` y ejecuta
   `sudo systemctl restart openpost` para cerrar el registro público.

El límite de subida inicial es 1 GiB. Ajusta `client_max_body_size` si necesitas
vídeos mayores. Las redes sociales requieren sus propias credenciales y
callbacks con este dominio; consulta la documentación de integraciones.

Referencias de Plesk:
[proxy a una aplicación local](https://support.plesk.com/hc/en-us/articles/12388464421143-How-to-pass-requests-from-a-Plesk-hosted-domain-to-the-application-listening-on-a-local-port),
[ubicaciones nginx duplicadas](https://support.plesk.com/hc/en-us/articles/12377110016151-Can-t-add-location-to-additional-nginx-directives-in-Plesk-nginx-emerg-duplicate-location).

## Actualizar

Guarda tus cambios en GitHub y vuelve a ejecutar el workflow. Antes de instalar
la nueva versión, realiza una copia verificable de PostgreSQL, `/var/lib/openpost`
y `/etc/openpost/openpost.env`. Conserva el ejecutable anterior.

Detén el servicio, reemplaza únicamente `/opt/openpost/openpost`, conserva
permisos `0755` y propietario root, y arráncalo otra vez. Verifica `/api/v1/ready`
y `/api/v1/version` por HTTPS. Las migraciones pueden impedir volver solo al
ejecutable antiguo; restaurar una versión anterior puede necesitar también la
copia de la base. No sustituyas el archivo de secretos al actualizar.

## Compilar en local sin Docker

Instala las versiones de Go de `apps/server/go.mod` y Bun de `package.json`,
además de Node.js. Desde la raíz del repositorio:

```bash
node deploy/plesk/build.mjs linux amd64
```

Genera `tmp/plesk/openpost-server-linux-amd64`, con CGO deshabilitado para evitar
dependencias de glibc específicas del equipo compilador. Para probar en Windows:

```powershell
node deploy/plesk/build.mjs windows amd64
```

El `.exe` queda en `tmp/plesk/`. Para ejecutarlo, crea una carpeta local privada
con `.env`, URLs `http://localhost:8080`, `OPENPOST_PORT=8080`, claves propias,
una conexión PostgreSQL local y un `OPENPOST_MEDIA_PATH` escribible. No reutilices
los secretos ni la base de producción para las pruebas.
