import { callManager } from './callManager'
import { cmdSignalParams, isMessageFromCurrentUser, textSignalParams } from './session'
import './utils'
import store from '../redux';
import { updateConfr, setCallStatus, CALLSTATUS } from '../redux/reducer'
const manager = {}

function chatClient() {
    const client = callManager.chatClient
    if (client == null) {
        throw new Error('CallKit is not initialized')
    }
    return client
}

function deliver(createMessage) {
    try {
        const message = createMessage()
        return chatClient().chatManager.sendMessage(message).then(
            (sent) => sent,
            (error) => {
                console.warn(error)
            }
        )
    } catch (error) {
        console.warn(error)
        return Promise.resolve()
    }
}

export const sendTextMsg = (conversationType, to, message, ext) => {
    const pending = deliver(() => chatClient().chatManager.createTextMessage(
        textSignalParams(conversationType, to, message, ext)
    ))

    if (ext.type === 0 || ext.type === 1) {
        const { dispatch } = store
        callManager.rtc.timer && clearTimeout(callManager.rtc.timer)
        callManager.rtc.timer = setTimeout(() => {
            console.warn('caller timeout')
            callManager.hangup('timeout', true)
            dispatch(setCallStatus(CALLSTATUS.idle))
        }, 30000)
    }
    return pending
}

export const sendCMDMsg = (conversationType, to, message, ext) => {
    const { dispatch } = store
    deliver(() => chatClient().chatManager.createCmdMessage(cmdSignalParams(to, ext))).then((sent) => {
        if (!sent) return
        dispatch(setCallStatus(CALLSTATUS.alerting))
    })
}

// callee
export const sendAlerting = (to, calleeDevId, callId) => {
    const { dispatch } = store
    if (!to) {
        console.error('to is undefined when send alerting.')
        return
    }
    const pending = deliver(() => chatClient().chatManager.createCmdMessage(cmdSignalParams(to, {
        action: 'alert',
        calleeDevId: chatClient().getClientResource(),
        callerDevId: calleeDevId,
        callId: callId,
        ts: Date.now(),
        msgType: 'rtcCallWithAgora',
    })))
    pending.then((sent) => {
        if (!sent) return
        dispatch(setCallStatus(CALLSTATUS.alerting))
    })
    callManager.rtc.timer && clearTimeout(callManager.rtc.timer)
    callManager.rtc.timer = setTimeout(() => {
        console.warn('callee timeout')
        callManager.hangup('timeout')
        dispatch(setCallStatus(CALLSTATUS.idle))
    }, 30000)
}

// caller
const confirmRing = (to, calleeDevId, callerDevId, callId) => {
    const { getState, dispatch } = store
    let confr = getState().confr
    let currentCallId = confr.callId
    let status = true
    if (callId !== currentCallId) {
        console.warn('not current call', callId, currentCallId)
        status = false
    }

    if (getState().callStatus > CALLSTATUS.receivedConfirmRing && ![2, 3].includes(confr.type)) { //in call
        console.warn('caller is busy', confr)
        status = false
    }
    // if (confr.calleeDevId && confr.calleeDevId != calleeDevId){
    // 	console.warn('calleeDevId is different')
    // 	status = false
    // }

    if (callerDevId !== chatClient().getClientResource()) {
        console.warn('caller device is different')
        return
    }

    deliver(() => chatClient().chatManager.createCmdMessage(cmdSignalParams(to, {
        action: 'confirmRing',
        status: status,
        callerDevId: chatClient().getClientResource(),
        calleeDevId: calleeDevId,
        callId: callId,
        ts: Date.now(),
        msgType: 'rtcCallWithAgora',
    }))).then((sent) => {
        if (!sent) return
        if (status) {
            if (getState().callStatus < CALLSTATUS.confirmRing) {
                dispatch(setCallStatus(CALLSTATUS.confirmRing))
            }
        }
    })
}

// callee
export const answerCall = (result, info) => {
    const { getState } = store
    info = info || {}
    let currentCallId = info.currentCallId || getState().confr.callId
    let callerDevId = info.callerDevId || getState().confr.callerDevId
    let to = info.to || getState().confr.callerIMName
    deliver(() => chatClient().chatManager.createCmdMessage(cmdSignalParams(to, {
        action: 'answerCall',
        result: result, // busy/accept/refuse
        callerDevId: callerDevId,
        calleeDevId: chatClient().getClientResource(),
        callId: currentCallId,
        ts: Date.now(),
        msgType: 'rtcCallWithAgora',
    })))
}

// caller
const confirmCallee = (to, calleeDevId, result) => {
    const { getState, dispatch } = store

    let confr = getState().confr
    let currentCallId = confr.callId

    if (!confr.calleeDevId && ![2, 3].includes(confr.type)) {
        dispatch(updateConfr({
            to: confr.confrName,
            ext: {
                channelName: confr.channel,
                token: confr.token,
                type: confr.type,
                callerDevId: confr.callerDevId,
                calleeDevId: calleeDevId,
                callId: confr.callId,
                calleeIMName: confr.calleeIMName,
                callerIMName: confr.callerIMName
            }
        }))
    } else if (confr.calleeDevId != calleeDevId && ![2, 3].includes(confr.type)) {
        result = 'refuse'
    }

    deliver(() => chatClient().chatManager.createCmdMessage(cmdSignalParams(to, {
        action: 'confirmCallee',
        result: result || 'accept', // busy/accept/refuse
        callerDevId: chatClient().getClientResource(),
        calleeDevId: calleeDevId,
        callId: currentCallId,
        ts: Date.now(),
        msgType: 'rtcCallWithAgora',
    }))).then((sent) => {
        if (!sent) return
        if (result == 'accept') {
            dispatch(setCallStatus(CALLSTATUS.confirmCallee))
        }
    })
}

export const cancelCall = (to) => {
    const { getState } = store
    let callerDevId = getState().confr.callerDevId
    let user = to || getState().confr.calleeIMName
    let currentCallId = getState().confr.callId
    if (!user) {
        console.warn('send cancelCall fail, to is undefined')
        return
    }
    deliver(() => chatClient().chatManager.createCmdMessage(cmdSignalParams(user, {
        action: 'cancelCall',
        callerDevId: callerDevId,
        callId: currentCallId,
        ts: Date.now(),
        msgType: 'rtcCallWithAgora',
    })))
}

function handleTextMessage(message) {
    const { getState, dispatch } = store
    if (message.conversationType !== 'singleChat') return;
    const state = getState()
    const { conf, callStatus } = state
    let { from, to } = message
    if (message.ext && message.ext.action === 'invite') {
        if (isMessageFromCurrentUser(message.from, chatClient().getCurrentUserId())) {
            return // msg from other device
        }
        if (message.conversationType == 'singleChat') {
            if (callStatus > CALLSTATUS.idle) { // busy
                answerCall('busy', { currentCallId: message.ext.callId, callerDevId: message.ext.callerDevId, to: from })
            } else {
                message.ext.calleeIMName = message.to;
                message.ext.callerIMName = message.from;
                dispatch(updateConfr(message))
                dispatch(setCallStatus(CALLSTATUS.alerting))
            }
        } else {
            const msgInfo = message.ext
            if (callStatus > CALLSTATUS.idle) {
                if (msgInfo.callId == conf.callId) {
                    dispatch(setCallStatus(CALLSTATUS.alerting))
                } else {
                    answerCall('busy', { currentCallId: msgInfo.callId, callerDevId: msgInfo.callerDevId, to: from })
                }
            }

            msgInfo.calleeIMName = chatClient().getCurrentUserId();
            msgInfo.callerIMName = from;
            dispatch(updateConfr({
                from,
                to,
                ext: msgInfo
            }))

            dispatch(setCallStatus(CALLSTATUS.alerting))
        }
    }
}

function handleCmdMessage(msg) {
    const { getState, dispatch } = store
    if (msg.body && msg.body.action === "rtcCall") {
        let msgInfo = msg.ext
        let deviceId = '';
        let callerDevId = ''
        let callId = '';
        let callVideo = store.getState();
        switch (msgInfo.action) {
            case "invite":
                return;
                if (isMessageFromCurrentUser(msg.from, chatClient().getCurrentUserId())) {
                    return // invite msg send by myself on another device
                }
                const state = getState()
                const { conf, callStatus } = state
                let { from, to } = msg
                if (callStatus > CALLSTATUS.idle) {
                    if (msgInfo.callId == conf.callId) {
                        dispatch(setCallStatus(CALLSTATUS.alerting))
                    } else {
                        answerCall('busy', { currentCallId: msgInfo.callId, callerDevId: msgInfo.callerDevId, to: from })
                    }
                }

                msgInfo.calleeIMName = chatClient().getCurrentUserId();
                msgInfo.callerIMName = from;
                dispatch(updateConfr({
                    from,
                    to,
                    ext: msgInfo
                }))

                dispatch(setCallStatus(CALLSTATUS.alerting))
                break;
            case "alert":
                deviceId = msgInfo.calleeDevId
                callerDevId = msgInfo.callerDevId
                callId = msgInfo.callId
                confirmRing(msg.from, deviceId, callerDevId, callId)
                break;
            case "confirmRing":
                if (msgInfo.calleeDevId != chatClient().getClientResource()) {
                    return // Multi-terminal case A message on the other end (calling a call from another device) caller
                }

                if (!msgInfo.status && callVideo.callStatus < CALLSTATUS.receivedConfirmRing) {
                    console.warn('The invitation has expired', msgInfo)
                    dispatch(setCallStatus(CALLSTATUS.idle))
                    callManager.hangup('invitation has expired')
                    callManager.rtc.timer && clearTimeout(callManager.rtc.timer)
                    return
                }
                deviceId = msgInfo.calleeDevId
                dispatch(setCallStatus(CALLSTATUS.receivedConfirmRing))
                // answerCall(msg.from, deviceId)
                // callManager.rtc.timer && clearTimeout(callManager.rtc.timer)
                break;
            case "answerCall":
                callManager.rtc.timer && clearTimeout(callManager.rtc.timer)
                deviceId = msgInfo.calleeDevId
                if (msgInfo.callerDevId != chatClient().getClientResource()) {
                    if (isMessageFromCurrentUser(msg.from, chatClient().getCurrentUserId())) {
                        if (msgInfo.result === 'accept') {
                            callManager.hangup('accepted on other devices')
                        } else if (msgInfo.result === 'refuse') {
                            callManager.hangup('refused on other devices')
                        }
                        dispatch(setCallStatus(CALLSTATUS.idle))
                        callManager.rtc.timer && clearTimeout(callManager.rtc.timer)
                        return console.warn('processed on other devices')
                    }
                    return // 多端情况另一端的消息 （被叫 在其他设备处理）
                }
                if (msgInfo.result !== 'accept') {
                    if (msgInfo.result === 'busy') {
                        console.warn('target is busy')
                    } else if (msgInfo.result === 'refuse') {
                        console.error('the target has refused')
                    }

                    if (![2, 3].includes(callVideo.confr.type)) { // 1v1 hang up，multi don't hang up
                        confirmCallee(msg.from, deviceId, msgInfo.result)
                        dispatch(setCallStatus(CALLSTATUS.idle))
                        let reason = msgInfo.result == 'busy' ? 'busy' : 'refused'
                        callManager.hangup(reason)
                    } else {
                        confirmCallee(msg.from, deviceId, 'refuse')
                    }
                } else {
                    confirmCallee(msg.from, deviceId, msgInfo.result)
                }
                break;
            case "confirmCallee":
                if (msgInfo.calleeDevId != chatClient().getClientResource() && callVideo.callStatus !== 7) {
                    callManager.hangup('processed on other devices')
                    dispatch(setCallStatus(CALLSTATUS.idle))
                    callManager.rtc.timer && clearTimeout(callManager.rtc.timer)
                    return
                }
                if (msg.ext.result != 'accept' && callVideo.callStatus !== 7) {
                    // Hang up when busy Refuse is received during a call
                    if (callVideo.callStatus !== 0) {
                        callManager.hangup(msg.ext.result)
                        dispatch(setCallStatus(CALLSTATUS.idle))
                    }

                    callManager.rtc.timer && clearTimeout(callManager.rtc.timer)
                    return
                }
                dispatch(setCallStatus(CALLSTATUS.confirmCallee))
                break;
            case "cancelCall":
                if (isMessageFromCurrentUser(msg.from, chatClient().getCurrentUserId())) {
                    return // msg from other device
                }
                if (msg.from == callVideo.confr.callerIMName) {
                    callManager.hangup('cancel')
                    dispatch(setCallStatus(CALLSTATUS.idle))
                }
                break;
            default:
                console.warn(`unexpected action ${msg.body.action}`)
                break;
        }
    }
}

export const addListener = () => {
    chatClient().chatManager.addEventHandler('message', {
        onMessage: (message) => {
            if (message.type === 'text') {
                handleTextMessage(message)
                return
            }
            if (message.type === 'cmd' && message.body && message.body.action === 'rtcCall') {
                handleCmdMessage(message)
            }
        },
    })
}
manager.sendAlerting = sendAlerting
