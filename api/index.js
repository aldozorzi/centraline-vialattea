// Vercel entrypoint (serverless function): reuses the existing Express app.
// Locally the server still starts with `npm start` (server/server.js);
// this file is only used when the project is deployed on Vercel.
import { createApp } from '../server/server.js';

export default createApp();
