/** Versioned loopback REST interface to the same explicitly granted browser sessions as MCP. */
import http from 'node:http';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createClient } from './client.mjs';
import errors from '../src/errors.js';
import { z } from 'zod';
import { operations, parseArguments } from './models.mjs';

/** Describe the versioned routes and shared request schemas for non-MCP consumers. */
function openapi() {
  const paths = Object.fromEntries(operations.map(([, operation, description, schema = {}]) => [
    '/api/v1/sessions/{browser_id}/' + operation,
    { post: { description, parameters: [{ name: 'browser_id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { required: true, content: { 'application/json': { schema: z.toJSONSchema(z.object(schema).strict()) } } },
      responses: { 200: { description: 'Operation result; screenshots return mimeType and base64 data.' },
        400: { description: 'Invalid arguments' }, 403: { description: 'Capability denied' },
        404: { description: 'Browser unavailable' }, 409: { description: 'Operation failed; code and retryable describe recovery.' } } } },
  ]));
  paths['/api/v1/sessions'] = { get: { description: 'Discover live owner-shared sessions, never credentials or unshared tabs.', responses: { 200: { description: 'Version and sessions with id, origin, mode and capabilities.' } } } };
  return { openapi: '3.1.0', info: { title: 'CoBrowse local API', version: '1.0.0' }, paths,
    security: [{ localToken: [] }], components: { securitySchemes: { localToken: { type: 'http', scheme: 'bearer' } } } };
}

/** Start a token-authenticated loopback service. Browser-origin requests are refused. */
export async function startLocalServer({ token, port = 43127, client = createClient() }) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw new Error('A 32-byte hex COBROWSE_API_TOKEN is required.');
  const server = http.createServer(async (request, response) => {
    const reply = (status, value) => {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      response.end(JSON.stringify(value));
    };
    const expectedHost = `127.0.0.1:${server.address().port}`;
    if (request.headers.host !== expectedHost || request.headers.origin || request.headers['sec-fetch-site']) {
      reply(403, { code: 'browser_request_refused' }); return;
    }
    const supplied = Buffer.from(request.headers.authorization || '');
    const expected = Buffer.from('Bearer ' + token);
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
      reply(401, { code: 'unauthorized' }); return;
    }
    try {
      if (request.method === 'GET' && request.url === '/api/v1/openapi.json') { reply(200, openapi()); return; }
      if (request.method === 'GET' && request.url === '/api/v1/sessions') {
        reply(200, await client.discover()); return;
      }
      const match = /^\/api\/v1\/sessions\/([a-f0-9]{24}|selected)\/([a-z_]+)$/.exec(request.url);
      if (request.method !== 'POST' || !match || !operations.some(item => item[1] === match[2])) {
        reply(404, { code: 'route_not_found' }); return;
      }
      if (request.headers['content-type'] !== 'application/json') { reply(415, { code: 'json_required' }); return; }
      let body = '';
      let size = 0;
      request.setEncoding('utf8');
      for await (const chunk of request) {
        size += Buffer.byteLength(chunk);
        if (size > 60000) { reply(413, { code: 'request_too_large' }); request.resume(); return; }
        body += chunk;
      }
      let args;
      try { args = JSON.parse(body || '{}'); } catch (_) { reply(400, { code: 'invalid_json' }); return; }
      if (!args || Array.isArray(args) || typeof args !== 'object') { reply(400, { code: 'invalid_args' }); return; }
      try { args = parseArguments(match[2], args); } catch (_) { reply(400, { code: 'invalid_args' }); return; }
      reply(200, await client.request(match[2], args, match[1]));
    } catch (error) {
      const code = errors.safeError(error);
      reply(code === 'capability_denied' ? 403 : code === 'browser_unavailable' ? 404 : 409,
        { code, retryable: errors.retryable.includes(code) });
    }
  });
  server.requestTimeout = 10000;
  server.headersTimeout = 10000;
  server.maxConnections = 32;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await startLocalServer({ token: process.env.COBROWSE_API_TOKEN, port: Number(process.env.COBROWSE_API_PORT || 43127) });
  console.error(`CoBrowse API: http://127.0.0.1:${server.address().port}/api/v1/sessions`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
}
