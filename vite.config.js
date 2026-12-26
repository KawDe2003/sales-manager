import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

function gymStatsDevPlugin() {
  return {
    name: 'gym-stats-dev-api',
    configureServer(server) {
      Object.assign(process.env, loadEnv('development', process.cwd(), ''));
      server.middlewares.use('/api/gym-stats', async (req, res, next) => {
        if (req.method !== 'GET') return next();
        try {
          const { default: handler } = await import('./api/gym-stats.js');
          const mockRes = {
            status(code) {
              res.statusCode = code;
              return this;
            },
            json(data) {
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(data));
            },
          };
          await handler(req, mockRes);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, message: err.message }));
        }
      });
      server.middlewares.use('/api/gym-users', async (req, res, next) => {
        if (req.method !== 'GET') return next();
        try {
          const { default: handler } = await import('./api/gym-users.js');
          const mockRes = {
            status(code) {
              res.statusCode = code;
              return this;
            },
            json(data) {
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(data));
            },
          };
          await handler(req, mockRes);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, message: err.message }));
        }
      });
      server.middlewares.use('/api/gym-access', async (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'POST') return next();
        try {
          let rawBody = '';
          if (req.method === 'POST') {
            rawBody = await new Promise((resolve) => {
              let data = '';
              req.on('data', chunk => { data += chunk; });
              req.on('end', () => resolve(data));
            });
          }
          req.body = rawBody;
          const urlObj = new URL(req.url || '/', 'http://localhost');
          req.query = Object.fromEntries(urlObj.searchParams.entries());
          const { default: handler } = await import('./api/gym-access.js');
          const mockRes = {
            setHeader(k, v) { res.setHeader(k, v); },
            status(code) {
              res.statusCode = code;
              return this;
            },
            json(data) {
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(data));
            },
          };
          await handler(req, mockRes);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, message: err.message }));
        }
      });
      server.middlewares.use('/api/gym-memberships', async (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'POST') return next();
        try {
          let rawBody = '';
          if (req.method === 'POST') {
            rawBody = await new Promise((resolve) => {
              let data = '';
              req.on('data', chunk => { data += chunk; });
              req.on('end', () => resolve(data));
            });
          }
          req.body = rawBody;
          const urlObj = new URL(req.url || '/', 'http://localhost');
          req.query = Object.fromEntries(urlObj.searchParams.entries());
          const { default: handler } = await import('./api/gym-memberships.js');
          const mockRes = {
            setHeader(k, v) { res.setHeader(k, v); },
            status(code) {
              res.statusCode = code;
              return this;
            },
            json(data) {
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(data));
            },
          };
          await handler(req, mockRes);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, message: err.message }));
        }
      });
      server.middlewares.use('/api/gym-attendance', async (req, res, next) => {
        if (req.method !== 'GET') return next();
        try {
          const urlObj = new URL(req.url || '/', 'http://localhost');
          req.query = Object.fromEntries(urlObj.searchParams.entries());
          const { default: handler } = await import('./api/gym-attendance.js');
          const mockRes = {
            setHeader(k, v) { res.setHeader(k, v); },
            status(code) {
              res.statusCode = code;
              return this;
            },
            json(data) {
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(data));
            },
          };
          await handler(req, mockRes);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, message: err.message }));
        }
      });
      server.middlewares.use('/api/gym-sms', async (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'POST') return next();
        try {
          let rawBody = '';
          if (req.method === 'POST') {
            rawBody = await new Promise((resolve) => {
              let data = '';
              req.on('data', chunk => { data += chunk; });
              req.on('end', () => resolve(data));
            });
          }
          req.body = rawBody;
          const urlObj = new URL(req.url || '/', 'http://localhost');
          req.query = Object.fromEntries(urlObj.searchParams.entries());
          const { default: handler } = await import('./api/gym-sms.js');
          const mockRes = {
            setHeader(k, v) { res.setHeader(k, v); },
            status(code) {
              res.statusCode = code;
              return this;
            },
            json(data) {
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(data));
            },
          };
          await handler(req, mockRes);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, message: err.message }));
        }
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), gymStatsDevPlugin()],
  server: {
    proxy: {
      '/api/quicksend': {
        target: 'https://quicksend.lk',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/quicksend/, '/Client/api.php')
      },
      '/api/etechno': {
        target: 'http://83.147.38.130:666',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/api\/etechno/, '')
      }
    }
  },
  build: {
    chunkSizeWarningLimit: 850,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-charts': ['recharts'],
          'vendor-icons': ['lucide-react'],
          'vendor-pdf': ['jspdf', 'jspdf-autotable', 'html2canvas']
        }
      }
    }
  }
})
