import app from "./app.js";

const PUERTO = Number(process.env.PORT || 3001);
app.listen(PUERTO, () => {
  console.log(`auth-service escuchando en el puerto ${PUERTO}`);
});
