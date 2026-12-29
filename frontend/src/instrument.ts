import * as Sentry from "@sentry/react";

// The DSN is a public client identifier. The environment variable allows it
// to be changed per deployment without changing application source.
const SENTRY_DSN =
  import.meta.env.VITE_SENTRY_DSN ||
  "https://ca5547876f8cba5daae9d6704965d670@o4512686349418496.ingest.us.sentry.io/4512686366720000";

Sentry.init({
  dsn: SENTRY_DSN,
  environment: import.meta.env.MODE,
  integrations: [Sentry.browserTracingIntegration()],
  // Keep production sampling modest. Session Replay stays disabled because
  // this prototype contains payment-like screens and user-entered values.
  tracesSampleRate: 0.1,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,
  sendDefaultPii: false,
  beforeSend(event) {
    // Never forward request payloads, headers, cookies, or user identity.
    if (event.request) {
      delete event.request.data;
      delete event.request.cookies;
      delete event.request.headers;
      delete event.request.query_string;
    }
    delete event.user;
    return event;
  },
  beforeBreadcrumb(breadcrumb) {
    // Console breadcrumbs can contain application audit details.
    return breadcrumb.category === "console" ? null : breadcrumb;
  },
});
