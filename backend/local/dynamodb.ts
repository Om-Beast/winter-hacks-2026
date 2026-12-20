import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const answers = async (url: string) => {
  try { await fetch(url, { signal: AbortSignal.timeout(800) }); return true; } catch { return false; }
};
async function waitFor(url: string, child: ChildProcess, seconds: number) {
  for (let i = 0; i < seconds * 4; i++) {
    if (await answers(url)) return true;
    if (child.exitCode !== null) return false;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

/**
 * Starts Amazon's own DynamoDB Local: the jar shipped in the dynamo-db-local package if Java 17+ is here,
 * otherwise the official amazon/dynamodb-local image. Data is in memory and disappears on exit.
 */
export async function startDynamoDB(port: number): Promise<{ endpoint: string; stop: () => void }> {
  const endpoint = `http://127.0.0.1:${port}`;
  if (await answers(endpoint)) return { endpoint, stop: () => {} };

  const lib = join(dirname(createRequire(import.meta.url).resolve('dynamo-db-local/package.json')), 'lib');
  const dir = join(lib, readdirSync(lib).find((d) => d.startsWith('dynamodb_local'))!);
  const attempts: [string, string[], string][] = [
    ['java', ['-Djava.library.path=./DynamoDBLocal_lib', '-jar', 'DynamoDBLocal.jar', '-inMemory', '-sharedDb', '-port', String(port)], dir],
    ['docker', ['run', '--rm', '--name', `blanketrun-ddb-${port}`, '-p', `127.0.0.1:${port}:8000`, 'amazon/dynamodb-local'], process.cwd()],
  ];
  for (const [command, args, cwd] of attempts) {
    const child = spawn(command, args, { cwd, stdio: 'ignore' });
    const missing = new Promise<false>((r) => child.once('error', () => r(false)));
    if (await Promise.race([waitFor(endpoint, child, command === 'docker' ? 90 : 25), missing])) {
      const stop = () => {
        child.kill();
        if (command === 'docker') spawnSync('docker', ['rm', '-f', `blanketrun-ddb-${port}`], { stdio: 'ignore' });
      };
      process.once('exit', stop);
      return { endpoint, stop };
    }
    child.kill();
  }
  throw new Error('DynamoDB Local needs Java 17+ or Docker. On Windows: winget install Amazon.Corretto.21.JDK, then open a new terminal.');
}
