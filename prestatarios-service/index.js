import app from "./app.js";

const PUERTO = Number(process.env.PORT || 3003);
app.listen(PUERTO, () => {
  console.log(`prestatarios-service escuchando en el puerto ${PUERTO}`);
});
