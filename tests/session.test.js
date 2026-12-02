const assert = require('node:assert/strict')
const test = require('node:test')
const {
  assertReadyClient,
  isMessageFromCurrentUser,
  textSignalParams,
  cmdSignalParams,
  createCallId,
} = require('../src/modules/session.js')

function readyClient(overrides = {}) {
  return {
    chatManager: {},
    getCurrentUserId: () => 'alice',
    getClientResource: () => 'web_1',
    ...overrides,
  }
}

test('assertReadyClient rejects a missing ChatManager', () => {
  assert.throws(
    () => assertReadyClient({ getCurrentUserId() {}, getClientResource() {} }),
    /ChatManager is not registered/
  )
})

test('assertReadyClient rejects a logged-out client', () => {
  assert.throws(
    () => assertReadyClient(readyClient({ getCurrentUserId: () => null })),
    /ChatClient is not logged in/
  )
})

test('assertReadyClient rejects a missing device resource', () => {
  assert.throws(
    () => assertReadyClient(readyClient({ getClientResource: () => '' })),
    /ChatClient has no client resource/
  )
})

test('assertReadyClient accepts a logged-in client', () => {
  assert.doesNotThrow(() => assertReadyClient(readyClient()))
})

test('isMessageFromCurrentUser matches this user and other devices only', () => {
  assert.equal(isMessageFromCurrentUser('alice', 'alice'), true)
  assert.equal(isMessageFromCurrentUser('alice/ios_2', 'alice'), true)
  assert.equal(isMessageFromCurrentUser('alice2', 'alice'), false)
  assert.equal(isMessageFromCurrentUser('bob', 'alice'), false)
})

test('textSignalParams maps the 1.x text fields', () => {
  const ext = { action: 'invite', callId: 'c1' }
  assert.deepEqual(textSignalParams('singleChat', 'bob', 'hello', ext), {
    conversationId: 'bob',
    conversationType: 'singleChat',
    content: 'hello',
    ext,
  })
})

test('cmdSignalParams is a singleChat rtcCall command', () => {
  const ext = { action: 'alert', callId: 'c1' }
  assert.deepEqual(cmdSignalParams('bob', ext), {
    conversationId: 'bob',
    conversationType: 'singleChat',
    action: 'rtcCall',
    ext,
  })
})

test('createCallId returns a uuid', () => {
  const id = createCallId()
  assert.equal(typeof id, 'string')
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
})
