import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { handler } from '../src/handler.ts';

/** Stands in for API Gateway only: turns HTTP into the v2 event shape and calls the same Lambda handler. */
export async function startServer(port: number) {
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const url = new URL(req.url ?? '/', 'http://localhost');
    const result = await handler({
      version: '2.0', routeKey: '$default', rawPath: url.pathname, rawQueryString: url.search.slice(1),
      headers: req.headers as Record<string, string>,
      requestContext: { http: { method: req.method ?? 'GET', path: url.pathname } },
      body: Buffer.concat(chunks).toString('utf8') || undefined, isBase64Encoded: false,
    } as unknown as APIGatewayProxyEventV2);
    res.writeHead(result.statusCode ?? 200, result.headers as Record<string, string>).end(result.body);
  });
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
  return { url: `http://localhost:${(server.address() as AddressInfo).port}`, close: () => { server.closeAllConnections(); server.close(); } };
}
