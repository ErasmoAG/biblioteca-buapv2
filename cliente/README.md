# Cliente React (Biblioteca BUAP v2)

Es el mismo cliente de la v1 (React 19, Vite y Tailwind). Se comunica solo con
el **API Gateway** en `http://localhost:3000/api` (ver `src/api.js`).

Cambio respecto a la v1: al cerrar sesión llama a `POST /api/auth/logout` para
que el token quede invalidado en Redis.

Con Docker se levanta junto con todo el sistema (`docker compose up --build`
desde la carpeta raíz). Para desarrollarlo fuera de Docker:

```powershell
npm ci
npm run dev
```
