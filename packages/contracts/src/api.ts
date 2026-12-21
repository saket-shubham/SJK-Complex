/**
 * Base path of the versioned HTTP API.
 * A breaking change needs a new version prefix; this one stays compatible for existing clients.
 */
export const API_BASE_PATH = '/api/v1';

/** Response and request header carrying the reference that ties a request to its log lines. */
export const REQUEST_ID_HEADER = 'X-Request-Id';
