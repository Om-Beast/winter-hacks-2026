/** Builds, deploys with SAM, adds sample data, then runs the race test against the live API. */
import { execFileSync, spawnSync } from 'node:child_process';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 20 || (major === 20 && minor < 11)) {
  console.error(`Node 20.11+ is needed, this is ${process.version}. In CloudShell: sudo npm i -g n && sudo n 22, then open a new tab.`);
  process.exit(1);
}

const stack = process.env.STACK_NAME ?? 'blanketrun';
const region = process.env.AWS_REGION ?? process.env.AWS_DEFAULT_REGION ?? 'ap-south-1';
const shell = process.platform === 'win32'; // npm, npx and sam are .cmd files on Windows
const run = (command, args, env = {}) => {
  console.log(`\n> ${command} ${args.join(' ')}`);
  const r = spawnSync(command, args, { stdio: 'inherit', shell, env: { ...process.env, AWS_REGION: region, ...env } });
  if (r.error || r.status !== 0) { console.error(`\nStopped: "${command}" failed. ${r.error?.message ?? ''}`); process.exit(1); }
};

run('npm', ['run', 'build']);
run('sam', ['deploy', '--template-file', 'template.yaml', '--stack-name', stack, '--region', region, '--resolve-s3',
  '--capabilities', 'CAPABILITY_IAM', '--no-confirm-changeset', '--no-fail-on-empty-changeset']);

const outputs = JSON.parse(execFileSync('aws', ['cloudformation', 'describe-stacks', '--stack-name', stack, '--region', region,
  '--query', 'Stacks[0].Outputs', '--output', 'json'], { encoding: 'utf8', shell }));
const out = (key) => outputs.find((o) => o.OutputKey === key).OutputValue;

run('npx', ['tsx', 'backend/local/seed.ts'], { TABLE_NAME: out('TableName') });
run('npx', ['tsx', 'scripts/race.ts', out('Url'), '2', '5'], { TABLE_NAME: out('TableName') });
console.log(`\nLive on AWS: ${out('Url')}\nTable: ${out('TableName')}   Region: ${region}\nRemove everything later with: sam delete --stack-name ${stack} --region ${region}`);
