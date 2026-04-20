# Trading Journal

Aplicación web para llevar un historial completo de operaciones de trading con análisis temporal, gráficos, y exportación a Excel.

**By Maxi Paponi**

---

## 🚀 Cómo publicar en Vercel (paso a paso)

### Requisitos previos

1. **Node.js instalado** (versión 18 o superior)
   - Descargá desde: https://nodejs.org/
   - Elegí la versión LTS (recomendada)
   - Instalá con las opciones por defecto

2. **Git instalado**
   - Descargá desde: https://git-scm.com/
   - Instalá con las opciones por defecto

3. **Cuenta en GitHub**
   - Creá una gratis en: https://github.com/

4. **Cuenta en Vercel**
   - Creá una gratis en: https://vercel.com/
   - Podés usar "Continue with GitHub" para vincularla directamente

---

### Paso 1: Descargar el proyecto

1. Descomprimí la carpeta `trading-journal-web` que te compartí
2. Abrí la Terminal (Mac) o Command Prompt (Windows)
3. Navegá a la carpeta del proyecto:
   ```bash
   cd ruta/donde/descomprimiste/trading-journal-web
   ```

---

### Paso 2: Instalar dependencias

En la terminal, ejecutá:

```bash
npm install
```

Esto descarga todas las librerías necesarias (React, Recharts, SheetJS, etc.). Tarda 1-2 minutos.

---

### Paso 3: Probar localmente

Para verificar que todo funciona, ejecutá:

```bash
npm run dev
```

Vas a ver algo como:

```
  VITE v5.4.2  ready in 523 ms

  ➜  Local:   http://localhost:5173/
  ➜  Network: use --host to expose
```

Abrí http://localhost:5173/ en tu navegador. Deberías ver la aplicación funcionando.

**Probá:**
- Cargar una operación manual
- Exportar a Excel
- Ver el dashboard

Cuando termines de probar, presioná `Ctrl + C` en la terminal para detener el servidor.

---

### Paso 4: Crear repositorio en GitHub

1. Andá a https://github.com/new
2. Ponele un nombre: `trading-journal` (o el que quieras)
3. Dejá todo lo demás como está (repo privado está bien)
4. Click en **"Create repository"**

GitHub te va a mostrar instrucciones. Ignoralas por ahora.

---

### Paso 5: Subir el proyecto a GitHub

En la terminal (asegurate de estar en la carpeta del proyecto), ejecutá estos comandos **uno por uno**:

```bash
git init
git add .
git commit -m "Primer commit - Trading Journal"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/trading-journal.git
git push -u origin main
```

**Importante:** Reemplazá `TU-USUARIO` por tu nombre de usuario de GitHub.

Si es la primera vez que usás Git, te va a pedir que configures tu nombre y email:

```bash
git config --global user.name "Tu Nombre"
git config --global user.email "tu@email.com"
```

Después repetí el `git commit` y `git push`.

---

### Paso 6: Conectar con Vercel

1. Andá a https://vercel.com/
2. Click en **"Add New..." → Project**
3. Si no conectaste GitHub aún, click en **"Connect GitHub Account"**
4. Autorizá a Vercel a acceder a tus repositorios
5. Buscá `trading-journal` en la lista de repos
6. Click en **"Import"**

Vercel detecta automáticamente que es un proyecto Vite. Las configuraciones deberían verse así:

- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Install Command:** `npm install`

7. Click en **"Deploy"**

Vercel va a:
- Instalar las dependencias
- Compilar el proyecto
- Publicarlo

Esto tarda **1-3 minutos**.

---

### Paso 7: ¡Listo! 🎉

Cuando termine, vas a ver una pantalla de éxito con:

- **URL de tu app:** algo como `https://trading-journal-abc123.vercel.app`
- Botón para **"Visit"** (visitarla)

**Copiá esa URL.** Es tu aplicación publicada en internet, accesible desde cualquier dispositivo.

---

## 📱 Instalar como app en tu celular (PWA)

### iPhone / iPad:

1. Abrí Safari y andá a tu URL de Vercel
2. Tocá el botón de **Compartir** (cuadrado con flecha hacia arriba)
3. Scrolleá y tocá **"Agregar a pantalla de inicio"**
4. Ponele un nombre: "Trading Journal"
5. Tocá **"Agregar"**

Ahora tenés un ícono en tu pantalla como cualquier app.

### Android:

1. Abrí Chrome y andá a tu URL de Vercel
2. Tocá el menú (tres puntos) → **"Agregar a pantalla de inicio"**
3. Confirmá

---

## 🔄 Actualizar la app después

Cada vez que quieras hacer cambios:

1. Editá el código localmente
2. Probalo con `npm run dev`
3. Subí los cambios a GitHub:
   ```bash
   git add .
   git commit -m "Descripción del cambio"
   git push
   ```
4. **Vercel detecta el push automáticamente** y publica la nueva versión en ~1 minuto

No tenés que tocar nada en Vercel. Todo es automático.

---

## 🛠️ Comandos útiles

```bash
# Correr localmente
npm run dev

# Compilar para producción (opcional, Vercel lo hace solo)
npm run build

# Ver la versión compilada localmente
npm run preview
```

---

## 🆘 Problemas comunes

### "npm: command not found"
→ Node.js no está instalado o no está en el PATH. Reinstalá Node.js.

### Error al hacer `git push`
→ Revisá que hayas reemplazado `TU-USUARIO` por tu usuario real de GitHub.
→ Puede que te pida usuario y contraseña. Si tenés 2FA activado en GitHub, necesitás un Personal Access Token en vez de tu contraseña.

### La app no se ve bien en el celular
→ Esperá 5 minutos y limpiá la caché del navegador. Vercel a veces tarda en propagar cambios.

### Los datos no se guardan entre dispositivos
→ Es normal. Los datos viven en el navegador local (localStorage). Si querés sincronización, necesitarías agregar un backend (Firebase, Supabase, etc.).

---

## 📧 Contacto

Cualquier duda, avisame.

**Autor:** Maxi Paponi  
**Versión:** 1.0.0
