const LOCAL_DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

/**
 * Resolves strict CORS headers for authenticated Edge Functions using ALLOWED_APP_ORIGIN
 * (comma-separated list allowed) plus safe local development ports.
 */
export function buildCorsHeaders(req: Request): Record<string, string> {
  const configuredRaw = Deno.env.get('ALLOWED_APP_ORIGIN') || Deno.env.get('APP_URL') || '';
  const allowedList = [
    ...configuredRaw
      .split(',')
      .map(normalizeOrigin)
      .filter(Boolean),
    ...LOCAL_DEV_ORIGINS,
  ];

  const requestOrigin = normalizeOrigin(req.headers.get('origin') ?? '');
  let allowedOrigin = allowedList[0] ?? 'http://localhost:5173';

  if (requestOrigin && allowedList.includes(requestOrigin)) {
    allowedOrigin = requestOrigin;
  } else if (configuredRaw.trim() === '*' && requestOrigin) {
    allowedOrigin = requestOrigin;
  }

  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  };
}

export function jsonCorsResponse(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      'Content-Type': 'application/json',
    },
  });
}
