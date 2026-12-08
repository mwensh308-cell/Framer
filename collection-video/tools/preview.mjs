// Serves the page on http://127.0.0.1:5173/ for a look in a normal browser (scrub with __seek(ms) in devtools).
import { serve } from './lib.mjs';
const { url } = await serve(Number(process.env.PORT) || 5173);
console.log(`open ${url}  (console: __seek(4000))`);
