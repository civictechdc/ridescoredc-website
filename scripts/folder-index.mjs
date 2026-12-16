import { existsSync } from 'node:fs';
import path from 'node:path';

// Redirects /survey to /survey/, as nginx does. Vite on its own serves the
// root page for /survey. Missing pages 404 via appType 'mpa' in vite.config.js.
//
// A redirect, not a rewrite: Vite only reloads a page on save when its address
// matches the file's, give or take a trailing slash.
export function folderIndex() {
  let root;

  return {
    name: 'ridescore:folder-index',

    configResolved(config) {
      root = config.root;
    },

    configureServer(server) {
      // Returning a function runs this after Vite's own middleware, so the
      // proxy (/tiles, /api) and existing files are handled first.
      return () => {
        server.middlewares.use((request, response, next) => {
          // Only page loads; other methods fall through to an error.
          if (request.method !== 'GET' && request.method !== 'HEAD') return next();

          const url = request.url || '/';
          const queryStart = url.indexOf('?');
          const pathname = queryStart === -1 ? url : url.slice(0, queryStart);
          const query = queryStart === -1 ? '' : url.slice(queryStart);

          // Vite already handles the slash form.
          if (pathname.endsWith('/')) return next();

          let decoded;
          try {
            decoded = decodeURIComponent(pathname);
          } catch {
            return next();
          }

          // Stay inside root, even with encoded `..`. path.relative rather than
          // a prefix test, since root uses forward slashes even on Windows.
          const folder = path.resolve(root, `.${decoded}`);
          const relative = path.relative(root, folder);
          const insideRoot =
            relative === '' ||
            (relative !== '..' &&
              !relative.startsWith(`..${path.sep}`) &&
              !path.isAbsolute(relative));

          if (insideRoot && existsSync(path.join(folder, 'index.html'))) {
            // 302, not nginx's 301: browsers cache a 301 beyond this dev server.
            response.statusCode = 302;
            response.setHeader('Location', `${pathname}/${query}`);
            response.end();
            return;
          }

          next();
        });
      };
    },
  };
}

