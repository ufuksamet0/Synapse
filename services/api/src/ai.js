import fs from 'node:fs';

export async function generateDiagram(prompt) {
  const values = {};
  if (process.env.AI_PROVIDER_FILE) {
    for (const line of fs.readFileSync(process.env.AI_PROVIDER_FILE, 'utf8').split('\n')) {
      const split = line.indexOf('=');
      if (split > 0) values[line.slice(0, split).trim().toLowerCase()] = line.slice(split + 1).trim();
    }
  }
  const base = process.env.AI_BASE_URL || values.baseurl;
  const key = process.env.AI_API_KEY || values.api || '';
  const model = (process.env.AI_MODEL || values['model id'] || '').replace(/\s+/g, '-').toLowerCase();
  if (!base || !model) throw new Error('Configure the AI provider before generating a diagram');
  const response = await fetch(base.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(90000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ model, max_tokens: 4096, response_format: { type: 'json_object' }, messages: [
      { role: 'system', content: 'Create an editable diagram. Return JSON {"objects":[{"type":"rect|ellipse|text|line","x":0,"y":0,"w":100,"h":60,"text":"label"}]}. Use at most 30 objects within an 800x600 board, numbers for geometry, plain text labels. Do not return executable code.' },
      { role: 'user', content: prompt },
    ] }),
  });
  if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}`);
  let size = 0; const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw new Error('Provider response exceeds the limit');
    chunks.push(chunk);
  }
  const body = JSON.parse(Buffer.concat(chunks).toString());
  const generated = JSON.parse(body.choices?.[0]?.message?.content || '{}');
  const allowed = new Set(['rect', 'ellipse', 'text', 'line']);
  if (!Array.isArray(generated.objects) || !generated.objects.length || generated.objects.length > 30) throw new Error('The model returned an invalid diagram');
  for (const object of generated.objects) {
    if (!allowed.has(object.type) || !['x','y','w','h'].every(k => typeof object[k] === 'number' && Number.isFinite(object[k])) || object.w <= 0 || object.h <= 0 || typeof object.text !== 'string') throw new Error('The model returned invalid objects');
  }
  return { objects: generated.objects, model: body.model || model };
}
