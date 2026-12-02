function assertReadyClient(client) {
  if (client == null || typeof client !== 'object') {
    throw new Error(`invalid parameter client: ${client}`)
  }
  if (client.chatManager == null) {
    throw new Error('ChatManager is not registered')
  }
  if (typeof client.getCurrentUserId !== 'function' || typeof client.getClientResource !== 'function') {
    throw new Error('ChatClient is not logged in')
  }
  const userId = client.getCurrentUserId()
  const deviceId = client.getClientResource()
  if (userId == null || userId === '') {
    throw new Error('ChatClient is not logged in')
  }
  if (deviceId == null || deviceId === '') {
    throw new Error('ChatClient has no client resource')
  }
}

function isMessageFromCurrentUser(from, userId) {
  return from === userId || (typeof from === 'string' && from.startsWith(`${userId}/`))
}

function textSignalParams(chatType, to, content, ext) {
  return {
    conversationId: to,
    conversationType: chatType,
    content,
    ext,
  }
}

function cmdSignalParams(to, ext) {
  return {
    conversationId: to,
    conversationType: 'singleChat',
    action: 'rtcCall',
    ext,
  }
}

function createCallId() {
  return crypto.randomUUID()
}

module.exports = {
  assertReadyClient,
  isMessageFromCurrentUser,
  textSignalParams,
  cmdSignalParams,
  createCallId,
}
