# Google Calendar plan

Phase 2 will implement Google OAuth 2.0 authorization-code flow with a signed, short-lived, single-use state value and server-side encrypted tokens. After an appointment commits, a worker creates/updates/deletes its event. Calendar failure records a retryable job failure and never invalidates the durable appointment.
