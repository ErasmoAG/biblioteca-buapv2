import app from "./app.js";

const PUERTO = Number(process.env.PORT || 3005);
app.listen(PUERTO, () => {
  console.log(`notificaciones-service escuchando en el puerto ${PUERTO}`);
});
