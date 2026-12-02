import { ChatClient, ChatManager } from 'agora-chat'
import { appKey } from './config'

const client = ChatClient.init({
    appKey,
    managers: [ChatManager],
})

export { client }
