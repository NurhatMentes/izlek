// İzlek — "Farkı ne?" Worker'ının giriş noktası.
// Workers çalışma ortamı ana modülün her dışa aktarımını bir giriş noktası sayar;
// bu yüzden burada yalnızca varsayılan işleyici dışa aktarılır, mantık core.js'tedir.
import { handleFetch } from './core.js';

export default {
    fetch: (request, env) => handleFetch(request, env)
};
