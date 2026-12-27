// Vercel entry point: the whole Express API runs as one serverless function.
// The React app is served as static files from client/dist (see vercel.json).
import app from '../server/src/app.js';

export default app;
