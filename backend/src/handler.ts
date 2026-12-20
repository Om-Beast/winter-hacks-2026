import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { ApiError, badRequest } from './errors.ts';
import * as repo from './repo.ts';
import * as service from './service.ts';
import { asset } from './static.ts';
import * as v from './validation.ts';

type Reply = { status: number; body: unknown };
type Route = [method: string, pattern: RegExp, run: (id: string, body: () => unknown) => Promise<Reply>];
const ok = (body: unknown, status = 200): Reply => ({ status, body });

const routes: Route[] = [
  ['GET', /^\/dashboard$/, async () => ok(await service.dashboard())],
  ['GET', /^\/pickups$/, async () => ok({ pickups: await service.pickups() })],
  ['POST', /^\/pickups$/, async (_, body) => ok({ pickup: await service.donate(v.newPickup(body())) }, 201)],
  ['POST', /^\/pickups\/([^/]+)\/claim$/, async (id, body) => ok(await repo.claimPickup(v.id(id, 'id'), v.volunteer(body())))],
  ['POST', /^\/pickups\/([^/]+)\/complete$/, async (id, body) => {
    const { volunteerId, shelterId } = v.completion(body());
    return ok(await repo.completePickup(v.id(id, 'id'), volunteerId, shelterId));
  }],
  ['POST', /^\/pickups\/([^/]+)\/release$/, async (id, body) => ok({ pickup: await repo.releasePickup(v.id(id, 'id'), v.completion(body()).volunteerId) })],
  ['PUT', /^\/shelters\/([^/]+)\/needs$/, async (id, body) => ok({ shelter: await repo.updateNeeds(v.id(id, 'id'), v.needsUpdate(body())) })],
];

const SECURITY = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
};

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext.http.method;
  const path = event.rawPath;
  try {
    const matches = routes.filter(([, pattern]) => pattern.test(path));
    const route = matches.find(([m]) => m === method);
    if (route) {
      const reply = await route[2](route[1].exec(path)?.[1] ?? '', () => parseBody(event));
      return json(reply.status, reply.body);
    }
    if (matches.length) throw new ApiError(405, 'METHOD_NOT_ALLOWED', `Use ${matches.map(([m]) => m).join(' or ')} here.`);
    const file = method === 'GET' ? asset(path) : undefined;
    if (file)
      return {
        statusCode: 200, body: file.body,
        headers: { ...SECURITY, 'content-type': file.type, 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' },
      };
    throw new ApiError(404, 'NOT_FOUND', 'There is nothing at this address.');
  } catch (error) {
    if (error instanceof ApiError)
      return json(error.status, { error: { code: error.code, message: error.message, ...error.details } });
    // Log the detail, return none of it.
    console.error(JSON.stringify({ message: 'request failed', method, path, name: (error as Error).name, detail: (error as Error).message }));
    return json(500, { error: { code: 'INTERNAL', message: 'Something went wrong on our side. Refresh to see the current state, then try again.' } });
  }
}

function parseBody(event: APIGatewayProxyEventV2): unknown {
  const raw = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString('utf8') : event.body ?? '';
  if (raw.length > 10_000) throw new ApiError(413, 'TOO_LARGE', 'The request body is too large.');
  try {
    return JSON.parse(raw);
  } catch {
    throw badRequest('The request body is not valid JSON.');
  }
}

const json = (statusCode: number, body: unknown): APIGatewayProxyStructuredResultV2 => ({
  statusCode, body: JSON.stringify(body),
  headers: { ...SECURITY, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
