// Runs only when no static file matches the request.
// App-only pages get the SPA shell; keep in step with src/routes/AppRoutes.jsx and htaccess.example.
const APP_ROUTES = /^\/((en\/)?booking\/(success|status)|(login|register|forgot-password|reset-password|unauthorized|dashboard)(\/.*)?)\/?$/

export default {
  fetch(request, env) {
    const url = new URL(request.url)
    if (APP_ROUTES.test(url.pathname)) {
      return env.ASSETS.fetch(new Request(new URL('/', url), request))
    }
    return env.ASSETS.fetch(request)
  },
}
