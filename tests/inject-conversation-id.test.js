const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const injectScript = fs.readFileSync(
  path.join(__dirname, '..', 'inject.js'),
  'utf8'
);

const TOKEN = 'test-token';
const CONVERSATION_ID = '22222222-2222-4222-8222-222222222222';
const GEMINI_CONVERSATION_ID = 'c_77ab2f6b9faa3039';
const GEMINI_DOM_FALLBACK_ID = '__gemini_temp_dom__';

test('registers the page interceptor declaratively before the isolated UI', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
  assert.equal(manifest.content_scripts[0].js[0], 'inject.js');
  assert.equal(manifest.content_scripts[0].world, 'MAIN');
  assert.equal(manifest.content_scripts[0].run_at, 'document_start');
  assert.equal(manifest.content_scripts[1].js[0], 'content.js');
  assert.equal(manifest.content_scripts[1].world, 'ISOLATED');
});

function createResponse(body) {
  return new Response(body);
}

function createJsonResponse(payload) {
  return Response.json(payload);
}

test('replays an early conversation ID when the isolated script pings the injector', async () => {
  const messages = [];
  let messageHandler;
  const window = {
    location: { hostname: 'chatgpt.com', origin: 'https://chatgpt.com' },
    fetch: async () => createResponse(`data: {"conversation_id":"${CONVERSATION_ID}"}\n\ndata: [DONE]\n`),
    postMessage(message) { messages.push(message); },
    addEventListener(type, callback) {
      if (type === 'message') messageHandler = callback;
    }
  };

  vm.runInNewContext(injectScript, {
    window,
    document: {},
    crypto: { randomUUID: () => TOKEN },
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await window.fetch('/backend-api/conversation', { method: 'POST' });
  await new Promise(resolve => setTimeout(resolve, 0));
  messages.length = 0;
  await messageHandler({
    source: window,
    origin: window.location.origin,
    data: { type: 'OAI_INJECTOR_PING' }
  });

  assert.equal(messages[0].type, 'OAI_INJECTOR_READY');
  assert.equal(messages[0].token, TOKEN);
  assert.equal(messages[1].type, 'OAI_CONVERSATION_ID');
  assert.equal(messages[1].conversationId, CONVERSATION_ID);
});

test('emits a conversation ID from a ChatGPT conversation stream response', async () => {
  const messages = [];
  const response = createResponse(
    `data: {"conversation_id":"${CONVERSATION_ID}","message":{"id":"message-1"}}\n\ndata: [DONE]\n`
  );
  const window = {
    location: {
      hostname: 'chatgpt.com',
      origin: 'https://chatgpt.com'
    },
    fetch: async () => response,
    postMessage(message) {
      if (message.type !== 'OAI_INJECTOR_READY') messages.push(message);
    },
    addEventListener() {}
  };

  vm.runInNewContext(injectScript, {
    crypto: { randomUUID: () => TOKEN },
    window,
    document: {},
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await window.fetch('/backend-api/conversation', { method: 'POST' });
  await new Promise(resolve => setTimeout(resolve, 0));

  assert.equal(messages.length, 1);
  assert.equal(messages[0].type, 'OAI_CONVERSATION_ID');
  assert.equal(messages[0].conversationId, CONVERSATION_ID);
  assert.equal(messages[0].token, TOKEN);
});

test('emits a conversation ID from the current ChatGPT f/conversation endpoint', async () => {
  const messages = [];
  const response = createResponse(
    `data: {\\"conversation_id\\":\\"${CONVERSATION_ID}\\"}\n\ndata: [DONE]\n`
  );
  const window = {
    location: {
      hostname: 'chatgpt.com',
      origin: 'https://chatgpt.com'
    },
    fetch: async () => response,
    postMessage(message) {
      if (message.type !== 'OAI_INJECTOR_READY') messages.push(message);
    },
    addEventListener() {}
  };

  vm.runInNewContext(injectScript, {
    crypto: { randomUUID: () => TOKEN },
    window,
    document: {},
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await window.fetch('/backend-api/f/conversation', { method: 'POST' });
  await new Promise(resolve => setTimeout(resolve, 0));

  assert.equal(messages.length, 1);
  assert.equal(messages[0].conversationId, CONVERSATION_ID);
});

test('emits a conversation ID when ChatGPT passes a Request-like POST object', async () => {
  const messages = [];
  const response = createResponse(
    `data: {"conversationId":"${CONVERSATION_ID}"}\n\ndata: [DONE]\n`
  );
  const window = {
    location: {
      hostname: 'chatgpt.com',
      origin: 'https://chatgpt.com'
    },
    fetch: async () => response,
    postMessage(message) {
      if (message.type !== 'OAI_INJECTOR_READY') messages.push(message);
    },
    addEventListener() {}
  };

  vm.runInNewContext(injectScript, {
    crypto: { randomUUID: () => TOKEN },
    window,
    document: {},
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await window.fetch({
    url: '/backend-api/conversation?temporary=true',
    method: 'POST'
  });
  await new Promise(resolve => setTimeout(resolve, 0));

  assert.equal(messages.length, 1);
  assert.equal(messages[0].conversationId, CONVERSATION_ID);
});

test('emits a conversation ID from a ChatGPT backend request body', async () => {
  const messages = [];
  const response = createResponse('{}');
  const window = {
    location: {
      hostname: 'chatgpt.com',
      origin: 'https://chatgpt.com'
    },
    fetch: async () => response,
    postMessage(message) {
      if (message.type !== 'OAI_INJECTOR_READY') messages.push(message);
    },
    addEventListener() {}
  };

  vm.runInNewContext(injectScript, {
    crypto: { randomUUID: () => TOKEN },
    window,
    document: {},
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await window.fetch('/backend-api/moderations', {
    method: 'POST',
    body: `conversation_id=${CONVERSATION_ID}`
  });

  assert.equal(messages.length, 1);
  assert.equal(messages[0].conversationId, CONVERSATION_ID);
});

test('emits a conversation ID from a ChatGPT conversation GET request', async () => {
  const messages = [];
  const response = createResponse('{}');
  const window = {
    location: {
      hostname: 'chatgpt.com',
      origin: 'https://chatgpt.com'
    },
    fetch: async () => response,
    postMessage(message) {
      if (message.type !== 'OAI_INJECTOR_READY') messages.push(message);
    },
    addEventListener() {}
  };

  vm.runInNewContext(injectScript, {
    crypto: { randomUUID: () => TOKEN },
    window,
    document: {},
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await window.fetch(`/backend-api/conversation/${CONVERSATION_ID}`, { method: 'GET' });

  assert.equal(messages.length, 1);
  assert.equal(messages[0].type, 'OAI_CONVERSATION_ID');
  assert.equal(messages[0].conversationId, CONVERSATION_ID);
  assert.equal(messages[0].token, TOKEN);
});

test('fetches the complete ChatGPT tree on export after a partial page response', async () => {
  const messages = [];
  let messageHandler = null;
  let conversationFetches = 0;
  const partialPayload = {
    conversation_id: CONVERSATION_ID,
    title: 'Long Chat',
    current_node: 'latest',
    mapping: {
      latest: { id: 'latest', parent: 'older', message: null }
    }
  };
  const completePayload = {
    ...partialPayload,
    mapping: {
      root: { id: 'root', parent: null, message: null },
      older: { id: 'older', parent: 'root', message: null },
      ...partialPayload.mapping
    }
  };
  const window = {
    location: {
      hostname: 'chatgpt.com',
      pathname: `/c/${CONVERSATION_ID}`,
      search: '',
      href: `https://chatgpt.com/c/${CONVERSATION_ID}`,
      origin: 'https://chatgpt.com'
    },
    fetch: async url => {
      if (url === '/api/auth/session') {
        return createJsonResponse({ accessToken: 'session-token' });
      }
      conversationFetches += 1;
      return createJsonResponse(conversationFetches === 1 ? partialPayload : completePayload);
    },
    postMessage(message) {
      if (message.type !== 'OAI_INJECTOR_READY') messages.push(message);
    },
    addEventListener(type, callback) {
      if (type === 'message') messageHandler = callback;
    }
  };

  vm.runInNewContext(injectScript, {
    crypto: { randomUUID: () => TOKEN },
    window,
    document: {},
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await window.fetch(`/backend-api/conversation/${CONVERSATION_ID}?current_node=latest`, {
    method: 'GET',
    headers: { Authorization: 'Bearer session-token' }
  });
  await new Promise(resolve => setTimeout(resolve, 0));

  await messageHandler({
    source: window,
    origin: window.location.origin,
    data: {
      type: 'OAI_EXPORT_REQUEST',
      conversationId: CONVERSATION_ID,
      platform: 'chatgpt',
      requestId: 'long-chat-request',
      token: TOKEN
    }
  });

  const exportResponse = messages.find(message => message.type === 'OAI_EXPORT_RESPONSE');
  assert.equal(conversationFetches, 2);
  assert.equal(exportResponse.success, true);
  assert.equal(exportResponse.data.mapping.older.parent, 'root');
});

const userOnly = {
  conversation_id: CONVERSATION_ID,
  title: 'Temporary Chat',
  current_node: 'user-node',
  mapping: {
    root: { id: 'root', parent: null, message: null },
    'user-node': {
      id: 'user-node',
      parent: 'root',
      message: {
        id: 'user-message',
        author: { role: 'user' },
        content: { content_type: 'text', parts: ['hi'] }
      }
    }
  }
};

async function exportTemporaryChat(payloads, nodes = []) {
  const messages = [];
  let messageHandler;
  const document = {
    title: 'ChatGPT',
    querySelector() { return null; },
    querySelectorAll(selector) {
      return nodes.filter(node => selector.includes(`[${node.attribute}="${node.role}"]`));
    }
  };
  const window = {
    location: {
      hostname: 'chatgpt.com',
      pathname: '/',
      search: '?temporary-chat=true',
      href: `https://chatgpt.com/?temporary-chat=true`,
      origin: 'https://chatgpt.com'
    },
    fetch: async url => {
      if (url === '/api/auth/session') return createJsonResponse({ accessToken: 'session-token' });
      const payload = payloads.shift();
      return payload instanceof Response ? payload : createJsonResponse(payload);
    },
    postMessage(message) {
      if (message.type !== 'OAI_INJECTOR_READY') messages.push(message);
    },
    addEventListener(type, callback) {
      if (type === 'message') messageHandler = callback;
    }
  };

  vm.runInNewContext(injectScript, {
    crypto: { randomUUID: () => TOKEN },
    window,
    document,
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await messageHandler({
    source: window,
    origin: window.location.origin,
    data: {
      type: 'OAI_EXPORT_REQUEST',
      conversationId: CONVERSATION_ID,
      platform: 'chatgpt',
      requestId: 'chatgpt-dom-request',
      token: TOKEN
    }
  });

  assert.equal(messages.length, 1);
  return messages[0];
}

function chatNode(attribute, role, textContent) {
  return {
    attribute, role, textContent,
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getAttribute(name) { return name === attribute ? role : null; }
  };
}

const answered = {
  ...userOnly,
  current_node: 'reply',
  mapping: {
    ...userOnly.mapping,
    reply: {
      parent: 'user-node',
      message: { author: { role: 'assistant' }, content: { parts: ['API reply'] } }
    }
  }
};

test('keeps the complete temporary ChatGPT response without needing rendered messages', async () => {
  const result = await exportTemporaryChat([answered]);
  assert.equal(result.success, true, result.error);
  assert.deepEqual(result.data, answered);
});

test('uses a complete retry when a temporary reply was initially missing', async () => {
  const result = await exportTemporaryChat([userOnly, answered]);
  assert.equal(result.success, true, result.error);
  assert.deepEqual(result.data, answered);
});

test('recovers the visible ChatGPT assistant reply when a temporary payload is user-only', async () => {
  const result = await exportTemporaryChat([userOnly, userOnly], [
    chatNode('data-message-author-role', 'user', 'hi'),
    chatNode('data-message-author-role', 'assistant', 'Hi! How can I help?')
  ]);
  assert.equal(result.success, true, result.error);
  assert.equal(result.data.extraction, 'dom');
  const currentMessage = result.data.mapping[result.data.current_node].message;
  assert.equal(currentMessage.author.role, 'assistant');
  assert.equal(currentMessage.content.parts[0], 'Hi! How can I help?');
});

test('exports rendered temporary turns when ChatGPT history is unavailable', async () => {
  const result = await exportTemporaryChat([new Response(null, { status: 404 })], [
    chatNode('data-turn', 'user', 'hi'),
    chatNode('data-turn', 'assistant', 'visible reply')
  ]);
  assert.equal(result.success, true, result.error);
  assert.equal(result.data.extraction, 'dom');
  assert.equal(result.data.mapping[result.data.current_node].message.content.parts[0], 'visible reply');
});

test('does not report success when the temporary chat has no assistant reply', async () => {
  const result = await exportTemporaryChat([userOnly, userOnly], [
    chatNode('data-turn', 'user', 'hi'),
    chatNode('data-turn', 'assistant', '  ')
  ]);
  assert.equal(result.success, false);
  assert.match(result.error, /Wait for the reply to finish/);
});

test('recovers mixed ChatGPT turn and message markup without accepting an older reply', async () => {
  const latest = {
    ...answered,
    current_node: 'followup',
    mapping: { ...answered.mapping, followup: { ...userOnly.mapping['user-node'], parent: 'reply' } }
  };
  const turn = chatNode('data-turn', 'assistant', 'first answer');
  const nested = chatNode('data-message-author-role', 'assistant', 'first answer');
  nested.parentElement = { closest: () => turn };
  turn.querySelectorAll = selector => selector === '.markdown' ? [nested] : [];
  const result = await exportTemporaryChat([latest, latest], [
    chatNode('data-message-author-role', 'user', 'hi'),
    turn, nested,
    chatNode('data-turn', 'user', 'follow-up'),
    chatNode('data-turn', 'assistant', 'second answer')
  ]);
  assert.equal(result.success, true, result.error);
  assert.deepEqual(Array.from(Object.values(result.data.mapping), node => node.message.content.parts[0]),
    ['hi', 'first answer', 'follow-up', 'second answer']);
});

test('emits a Gemini conversation ID from a batchexecute response', async () => {
  const messages = [];
  const response = createResponse(
    `[["wrb.fr","hNvQHb","[[\"${GEMINI_CONVERSATION_ID}\"]]",null,null,null,"generic"]]`
  );
  const window = {
    location: {
      hostname: 'gemini.google.com',
      origin: 'https://gemini.google.com'
    },
    fetch: async () => response,
    postMessage(message) {
      if (message.type !== 'OAI_INJECTOR_READY') messages.push(message);
    },
    addEventListener() {}
  };

  vm.runInNewContext(injectScript, {
    crypto: { randomUUID: () => TOKEN },
    window,
    document: {},
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await window.fetch('/_/BardChatUi/data/batchexecute?rpcids=hNvQHb&source-path=%2Fapp', {
    method: 'POST',
    body: 'f.req=test'
  });
  await new Promise(resolve => setTimeout(resolve, 0));

  assert.equal(messages.length, 1);
  assert.equal(messages[0].type, 'OAI_CONVERSATION_ID');
  assert.equal(messages[0].conversationId, GEMINI_CONVERSATION_ID);
  assert.equal(messages[0].platform, 'gemini');
  assert.equal(messages[0].token, TOKEN);
});

test('emits a Gemini conversation ID from a StreamGenerate response', async () => {
  const messages = [];
  const response = createResponse(
    `[["wrb.fr","StreamGenerate","[[null,[\"${GEMINI_CONVERSATION_ID}\"]]]",null,null,null,"generic"]]`
  );
  const window = {
    location: {
      hostname: 'gemini.google.com',
      origin: 'https://gemini.google.com'
    },
    fetch: async () => response,
    postMessage(message) {
      if (message.type !== 'OAI_INJECTOR_READY') messages.push(message);
    },
    addEventListener() {}
  };

  vm.runInNewContext(injectScript, {
    crypto: { randomUUID: () => TOKEN },
    window,
    document: {},
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await window.fetch('/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate?source-path=%2Fapp', {
    method: 'POST',
    body: 'f.req=test'
  });
  await new Promise(resolve => setTimeout(resolve, 0));

  assert.equal(messages.length, 1);
  assert.equal(messages[0].conversationId, GEMINI_CONVERSATION_ID);
  assert.equal(messages[0].platform, 'gemini');
});

test('does not use the first Gemini sidebar conversation as the active chat ID', async () => {
  const messages = [];
  const response = createResponse(
    `[["wrb.fr","MaZiqc","[[\"c_first-sidebar-chat\"]]",null,null,null,"generic"]]`
  );
  const window = {
    location: {
      hostname: 'gemini.google.com',
      origin: 'https://gemini.google.com'
    },
    fetch: async () => response,
    postMessage(message) {
      if (message.type !== 'OAI_INJECTOR_READY') messages.push(message);
    },
    addEventListener() {}
  };

  vm.runInNewContext(injectScript, {
    crypto: { randomUUID: () => TOKEN },
    window,
    document: {},
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await window.fetch('/_/BardChatUi/data/batchexecute?rpcids=MaZiqc&source-path=%2Fapp', {
    method: 'POST',
    body: 'f.req=test'
  });
  await new Promise(resolve => setTimeout(resolve, 0));

  assert.equal(messages.length, 0);
});

test('exports the current Gemini temporary DOM when no conversation ID exists', async () => {
  const messages = [];
  let messageHandler = null;
  const userNode = {
    tagName: 'USER-QUERY',
    textContent: 'hi',
    getAttribute(name) {
      return name === 'data-message-author-role' ? 'user' : null;
    },
    contains() { return false; },
    compareDocumentPosition() { return 4; }
  };
  const assistantNode = {
    tagName: 'MODEL-RESPONSE',
    textContent: 'Hello! How can I help you today?',
    getAttribute(name) {
      return name === 'data-message-author-role' ? 'assistant' : null;
    },
    contains() { return false; },
    compareDocumentPosition() { return 2; }
  };
  const document = {
    currentScript: { dataset: { token: TOKEN } },
    title: 'Gemini',
    querySelectorAll(selector) {
      if (selector.includes('user-query')) return [userNode];
      if (selector.includes('model-response')) return [assistantNode];
      return [];
    }
  };
  const window = {
    location: {
      hostname: 'gemini.google.com',
      pathname: '/app',
      origin: 'https://gemini.google.com'
    },
    fetch: async () => ({ ok: false }),
    postMessage(message) {
      if (message.type !== 'OAI_INJECTOR_READY') messages.push(message);
    },
    addEventListener(type, callback) {
      if (type === 'message') messageHandler = callback;
    }
  };

  vm.runInNewContext(injectScript, {
    crypto: { randomUUID: () => TOKEN },
    window,
    document,
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await messageHandler({
    source: window,
    origin: window.location.origin,
    data: {
      type: 'OAI_EXPORT_REQUEST',
      conversationId: GEMINI_DOM_FALLBACK_ID,
      platform: 'gemini',
      requestId: 'dom-request',
      token: TOKEN
    }
  });

  assert.equal(messages.length, 1);
  assert.equal(messages[0].success, true);
  assert.equal(messages[0].data.extraction, 'dom');
  assert.equal(JSON.stringify(messages[0].data.blocks), JSON.stringify([{
    userText: 'hi',
    assistantText: 'Hello! How can I help you today?',
    thoughtsText: null,
    tsPair: null
  }]));
});

test('emits a Claude conversation ID from a conversation API request', async () => {
  const messages = [];
  const response = createResponse('{}');
  const window = {
    location: {
      hostname: 'claude.ai',
      origin: 'https://claude.ai'
    },
    fetch: async () => response,
    postMessage(message) {
      if (message.type !== 'OAI_INJECTOR_READY') messages.push(message);
    },
    addEventListener() {}
  };

  vm.runInNewContext(injectScript, {
    crypto: { randomUUID: () => TOKEN },
    window,
    document: {},
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await window.fetch(`/api/organizations/${CONVERSATION_ID}/chat_conversations/${CONVERSATION_ID}/messages`, {
    method: 'POST',
    body: '{}'
  });

  assert.equal(messages.length, 1);
  assert.equal(messages[0].conversationId, CONVERSATION_ID);
  assert.equal(messages[0].platform, 'claude');
});

test('emits a Perplexity conversation ID from a thread response', async () => {
  const messages = [];
  const response = createResponse('{"threadId":"temporary-thread-123"}');
  const window = {
    location: {
      hostname: 'www.perplexity.ai',
      origin: 'https://www.perplexity.ai'
    },
    fetch: async () => response,
    postMessage(message) {
      if (message.type !== 'OAI_INJECTOR_READY') messages.push(message);
    },
    addEventListener() {}
  };

  vm.runInNewContext(injectScript, {
    crypto: { randomUUID: () => TOKEN },
    window,
    document: {},
    Headers,
    TextDecoder,
    URL,
    console: { log() {}, error() {} },
    setTimeout,
    clearTimeout
  }, { filename: 'inject.js' });

  await window.fetch('/api/threads', { method: 'POST', body: '{}' });
  await new Promise(resolve => setTimeout(resolve, 0));

  assert.equal(messages.length, 1);
  assert.equal(messages[0].conversationId, 'temporary-thread-123');
  assert.equal(messages[0].platform, 'perplexity');
});
