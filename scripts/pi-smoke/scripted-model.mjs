// A local OpenAI-compatible chat server that answers with prepared turns instead of a model, so a check can drive pi
// with exact tool calls. Each request to /v1/chat/completions gets the next turn:
//   { "tool": "<name>", "args": { ... } }   a tool call
//   { "text": "..." }                        a final answer
// After the last turn every request gets "done". Streaming (SSE) and plain JSON are both answered.
import http from 'node:http';

export function startScriptedModel(turns) {
  const requests = [];
  let next = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      if (req.method === 'GET' && req.url?.endsWith('/models')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({ data: [{ id: 'scripted', object: 'model' }] }),
        );
        return;
      }
      if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
        res.writeHead(404).end();
        return;
      }
      const parsed = JSON.parse(body || '{}');
      requests.push(parsed);
      const turn = turns[next++] ?? { text: 'done' };
      const id = `call_${next}`;
      const delta = turn.tool
        ? {
            role: 'assistant',
            tool_calls: [
              {
                index: 0,
                id,
                type: 'function',
                function: {
                  name: turn.tool,
                  arguments: JSON.stringify(turn.args ?? {}),
                },
              },
            ],
          }
        : { role: 'assistant', content: turn.text };
      const finish = turn.tool ? 'tool_calls' : 'stop';
      const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };
      if (parsed.stream) {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const chunk = (choice, extra = {}) =>
          res.write(
            `data: ${JSON.stringify({ id: `chat_${next}`, object: 'chat.completion.chunk', created: 0, model: 'scripted', choices: [choice], ...extra })}\n\n`,
          );
        chunk({ index: 0, delta, finish_reason: null });
        chunk({ index: 0, delta: {}, finish_reason: finish }, { usage });
        res.end('data: [DONE]\n\n');
        return;
      }
      const message = turn.tool
        ? {
            role: 'assistant',
            content: null,
            tool_calls: delta.tool_calls.map(({ index: _i, ...t }) => t),
          }
        : { role: 'assistant', content: turn.text };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          id: `chat_${next}`,
          object: 'chat.completion',
          created: 0,
          model: 'scripted',
          choices: [{ index: 0, message, finish_reason: finish }],
          usage,
        }),
      );
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}/v1`,
        requests,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}
