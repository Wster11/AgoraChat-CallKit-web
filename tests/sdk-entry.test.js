const assert = require('node:assert/strict')
const test = require('node:test')

test('agora-chat 2.0 exports ChatClient and ChatManager', () => {
  const sdk = require('agora-chat')
  assert.equal(typeof sdk.ChatClient.init, 'function')
  assert.equal(typeof sdk.ChatManager, 'function')
})
