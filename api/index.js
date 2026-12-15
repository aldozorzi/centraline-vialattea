// Entrypoint Vercel (funzione serverless): riusa l'app Express esistente.
// In locale il server continua a partire con `npm start` (server/server.js);
// questo file serve solo quando il progetto è deployato su Vercel.
import { createApp } from '../server/server.js';

export default createApp();
