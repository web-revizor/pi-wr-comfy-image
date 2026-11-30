// Loads the packed plugin into pi (RPC mode) with an empty temporary home, runs slash commands and records the
// active tools after each one, load errors and extension errors.
//
//   node scripts/pi-smoke.mjs [--config '<json>'] [--keep] ["/command args" ...]
//
// --config  plugin config written to <tmp home>/.pi/agent/wr-comfy-image.json (default: {}); `@<file>` reads it
//           from a file (JSON in arguments loses its quotes through pwsh).
// --keep    keep the temporary folder.
// --pi-arg  one more argument for pi, repeatable: --pi-arg --tools --pi-arg read
// --model-script <file>  JSON list of model turns ({"tool","args"} or {"text"}) served by scripted-model.mjs as the
//           model "scripted/scripted"; a step without a leading "/" is then sent as a prompt and runs to agent_end,
//           recording every tool call (nested codemode calls included) with its arguments and result.
// --timeout <s>  whole run limit (default 120).
// PI_BIN    pi executable (default: `pi` on PATH).
// Result: test-results/pi-smoke/<timestamp>.json; exit 1 on any error, dialog or missing response.
import { spawn, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startScriptedModel } from './pi-smoke/scripted-model.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
let config = '{}';
let keep = false;
const commands = [];
const piArgs = [];
let modelScript;
let timeoutS = 120;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--config') {
    const value = args[++i];
    config = value.startsWith('@')
      ? readFileSync(value.slice(1), 'utf8')
      : value;
  } else if (args[i] === '--keep') keep = true;
  else if (args[i] === '--pi-arg') piArgs.push(args[++i]);
  else if (args[i] === '--model-script') modelScript = args[++i];
  else if (args[i] === '--timeout') timeoutS = Number(args[++i]);
  else commands.push(args[i]);
}
JSON.parse(config);

const TIMEOUT_MS = timeoutS * 1000;
const tmp = mkdtempSync(path.join(os.tmpdir(), 'pi-smoke-'));
const home = path.join(tmp, 'home');
const agentDir = path.join(home, '.pi', 'agent');
mkdirSync(agentDir, { recursive: true });
writeFileSync(path.join(agentDir, 'wr-comfy-image.json'), config);
const model = modelScript
  ? await startScriptedModel(JSON.parse(readFileSync(modelScript, 'utf8')))
  : undefined;
if (model) {
  writeFileSync(
    path.join(agentDir, 'models.json'),
    JSON.stringify({
      providers: {
        scripted: {
          baseUrl: model.url,
          api: 'openai-completions',
          apiKey: 'scripted',
          models: [{ id: 'scripted', contextWindow: 100000, maxTokens: 4000 }],
        },
      },
    }),
  );
}

const win = process.platform === 'win32';
const run = (cmd, argv, opts = {}) => {
  const r = spawnSync(cmd, argv, { encoding: 'utf8', shell: win, ...opts });
  if (r.status !== 0)
    throw new Error(
      `${cmd} ${argv.join(' ')} failed:\n${r.stderr || r.stdout}`,
    );
  return r.stdout;
};

let child;
const report = {
  started: new Date().toISOString(),
  commands: [],
  errors: [],
  dialogs: [],
  stderr: '',
};
const finish = (code) => {
  void model?.close();
  if (child && child.exitCode === null) {
    if (win) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
    else child.kill('SIGKILL');
  }
  const outDir = path.join(root, 'test-results', 'pi-smoke');
  mkdirSync(outDir, { recursive: true });
  const file = path.join(
    outDir,
    `${report.started.replace(/[:.]/g, '-')}.json`,
  );
  writeFileSync(file, JSON.stringify(report, null, 2));
  if (!keep) rmSync(tmp, { recursive: true, force: true });
  console.log(
    JSON.stringify({ ...report, stderr: report.stderr.slice(-2000) }, null, 2),
  );
  console.log(`report: ${file}${keep ? `\ntemp: ${tmp}` : ''}`);
  process.exit(code);
};
const timer = setTimeout(() => {
  report.errors.push(`timeout after ${TIMEOUT_MS} ms`);
  finish(1);
}, TIMEOUT_MS);

try {
  run('npm', ['pack', '--pack-destination', tmp], { cwd: root });
  const tgz = readdirSync(tmp).find((f) => f.endsWith('.tgz'));
  run('tar', ['-xzf', tgz], { cwd: tmp });
} catch (err) {
  report.errors.push(String(err));
  finish(1);
}

const pkg = path.join(tmp, 'package');
report.package = pkg;
child = spawn(
  process.env.PI_BIN ?? 'pi',
  [
    '--mode',
    'rpc',
    '--no-session',
    '--offline',
    '--no-context-files',
    '-e',
    path.join(pkg, 'dist', 'pi-wr-comfy-image.js'),
    '-e',
    path.join(root, 'scripts', 'pi-smoke', 'probe.mjs'),
    ...(model ? ['--model', 'scripted/scripted'] : []),
    ...piArgs,
  ],
  {
    cwd: tmp,
    shell: win,
    env: {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      PI_SKIP_VERSION_CHECK: '1',
    },
  },
);
child.stderr.on('data', (d) => (report.stderr += d));

const pending = new Map();
let nextId = 1;
let current;
let buffer = '';
let agentEnd;
const callsById = new Map();
child.stdout.on('data', (d) => {
  buffer += d;
  let nl;
  while ((nl = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (!line.startsWith('{')) continue;
    const msg = JSON.parse(line);
    if (msg.type === 'response' && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    } else if (msg.type === 'tool_execution_start') {
      const call = {
        tool: msg.toolName,
        args: msg.args,
        ...(msg.parentToolCallId ? { nested: true } : {}),
      };
      callsById.set(msg.toolCallId, call);
      (current.calls ??= []).push(call);
    } else if (msg.type === 'tool_execution_end') {
      const call = callsById.get(msg.toolCallId);
      if (call) {
        call.isError = Boolean(msg.isError);
        call.result = (msg.result?.content ?? [])
          .map((c) => c.text ?? '')
          .join('')
          .slice(0, 4000);
      }
    } else if (msg.type === 'agent_end') {
      agentEnd?.();
    } else if (msg.type === 'extension_error') {
      report.errors.push(msg);
    } else if (msg.type === 'extension_ui_request') {
      if (msg.method === 'notify') {
        const text = msg.message ?? '';
        if (text.startsWith('smoke-tools '))
          current.tools = JSON.parse(text.slice(12));
        else
          (current.notices ??= []).push({
            type: msg.notifyType ?? 'info',
            text,
          });
        if (msg.notifyType === 'error') report.errors.push(text);
      } else if (
        ['select', 'confirm', 'input', 'editor'].includes(msg.method)
      ) {
        report.dialogs.push({
          command: current?.command,
          method: msg.method,
          title: msg.title,
        });
        child.stdin.write(
          `${JSON.stringify({ type: 'extension_ui_response', id: msg.id, cancelled: true })}\n`,
        );
      } else if (msg.method === 'setStatus') {
        (current.status ??= []).push(msg);
      }
    }
  }
});
child.on('exit', (code) => {
  if (pending.size) {
    report.errors.push(
      `pi exited (${code}) with ${pending.size} unanswered request(s)`,
    );
    finish(1);
  }
});

const send = (cmd) =>
  new Promise((resolve) => {
    const id = `r${nextId++}`;
    pending.set(id, resolve);
    child.stdin.write(`${JSON.stringify({ id, ...cmd })}\n`);
  });

const step = async (command) => {
  current = { command };
  report.commands.push(current);
  if (command) {
    const done = command.startsWith('/')
      ? undefined
      : new Promise((resolve) => (agentEnd = resolve));
    const r = await send({ type: 'prompt', message: command });
    current.response = r.success ? r.data : r.error;
    if (!r.success) report.errors.push(`${command}: ${r.error}`);
    else await done;
  }
  await send({ type: 'prompt', message: '/smoke-tools' });
};

await send({ type: 'get_state' });
await step(undefined);
for (const c of commands) await step(c);
clearTimeout(timer);
const loadErrors = /error|failed to load|cannot find/i.test(report.stderr);
if (loadErrors) report.errors.push('stderr mentions an error');
finish(report.errors.length || report.dialogs.length ? 1 : 0);
