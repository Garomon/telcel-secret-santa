# Intercambio MarTech

App para organizar un intercambio de regalos (amigo secreto) con tema. Edición 2026: **termos**.

## Qué hace

- **Una sola liga para todos.** Cada quien toca su nombre y crea su propio PIN de 4 números. Ni quien organiza conoce los PIN.
- **Ficha del regalo.** Cada persona dice qué le late (tipo, tamaño, colores, qué toma, qué no) para que quien le regale le atine.
- **Sorteo en un solo círculo.** Nadie se regala a sí mismo, no hay parejas cruzadas y se pueden excluir parejas. Nadie ve el sorteo completo, tampoco quien organiza.
- **Destape.** Cuando hay sorteo, cada quien mantiene presionado el termo para ver a quién le regala, con su ficha, ideas de búsqueda y preguntas anónimas.
- **«Ya tengo su regalo».** El equipo ve cuántos regalos están listos, no para quién.
- **Modo fiesta.** Para proyectar el día del intercambio: una ruleta elige quién empieza y la entrega sigue en cadena. Abrirlo deja registrada la hora a la vista de todos.

## Cómo está hecho

| Parte | Dónde | Notas |
|---|---|---|
| Lógica | `db/schema.js` | Funciones de Postgres (`ix.*`). Es la única fuente de la lógica. Idempotente. |
| Lista blanca | `db/spec.js` | Qué funciones puede pedir el navegador y con qué tipos. |
| API | `api/rpc.js` | Una función serverless: recibe `{fn, args}` y ejecuta `select ix.fn(…)`. Instala el esquema sola. |
| Pantallas | `src/` | React + Vite. `/` participantes, `/admin` organizar, `/fiesta` modo fiesta. |
| Pruebas | `tests/` | `db.test.mjs` (lógica, 258 pruebas) y `api.test.mjs` (API con el driver real, 41), contra un Postgres en memoria. |

El navegador nunca toca tablas ni trae llaves: todo pasa por `/api/rpc`.

## Juego limpio

Nadie ve el sorteo completo, tampoco quien organiza. Lo único que podría delatarlo deja huella **a la vista de todos** en la página, en el bloque «Juego limpio»:

- **Repetir el sorteo:** hay un contador público de cuántas veces se ha hecho.
- **Parejas excluidas:** máximo una pareja por persona (con más se podría dirigir el sorteo) y todos las ven.
- **Liberar un PIN con el sorteo hecho:** queda anotado de quién y a qué hora (quien tome ese nombre ve a quién le regala).
- **Abrir el modo fiesta:** queda anotada la hora.

Además:

- Los intentos fallidos de PIN y de contraseña se bloquean por persona **y por red**, con bloqueos cada vez más largos (5 min, 20 min, 80 min… hasta 24 h). Así nadie adivina un PIN a fuerza de intentos ni deja fuera a otra persona.
- Quien organiza entra con su contraseña y el navegador guarda sólo una ficha de sesión, nunca la contraseña.
- Límite honesto: quien administra la base de datos puede leer el sorteo directo en la tabla. La app no puede evitarlo.

## Correrla en tu compu

```bash
npm install
npm run dev      # http://localhost:5174  (modo demo: la base vive en el navegador, con datos de mentira)
npm test         # lógica + API
npm run build
```

En cualquier despliegue, `?demo=1` abre el mismo modo demo sin tocar los datos reales.

## Publicarla

1. Proyecto en Vercel conectado a este repositorio (framework: Vite).
2. Una base Postgres y su cadena de conexión en la variable `DATABASE_URL` (o `POSTGRES_URL`). El esquema se crea solo en la primera visita.
3. Abrir `/admin`: la primera persona que entra crea la contraseña de quien organiza. Hazlo en cuanto publiques.
4. En `/admin`: datos del evento, lista de nombres y copiar la liga de invitación.

## Lo que no hay que hacer

- No subir archivos `.env` ni cadenas de conexión al repositorio (es público).
- No abrir el modo fiesta antes del intercambio: muestra el sorteo completo.
