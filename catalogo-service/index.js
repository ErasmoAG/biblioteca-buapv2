import app from "./app.js";

const PUERTO = Number(process.env.PORT || 3002);
app.listen(PUERTO, () => {
  console.log(`catalogo-service escuchando en el puerto ${PUERTO}`);
});
