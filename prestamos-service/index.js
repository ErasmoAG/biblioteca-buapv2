import app from "./app.js";

const PUERTO = Number(process.env.PORT || 3004);
app.listen(PUERTO, () => {
  console.log(`prestamos-service escuchando en el puerto ${PUERTO}`);
});
