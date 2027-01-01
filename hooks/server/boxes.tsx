// What the pane shows of the server: signing in, and devices to trust or not.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderInput } from 'claude-code'
import { forgetDevice, trustDevice } from './apply'
import { connection } from './connection'
import { countsAs, deviceName, keepDevice, readDevices, readRefused, waitingNote } from './devices'
import { cancelSignIn, pastedSignIn } from './sign-in'
import { enlarged } from '../settings'
import type { Step } from '../settings'
import { START } from '../start'
import { count } from '../text'

// The session's state read or written here. Each file has to name its own.
const textSize = atom({ plugin: 'cc-docket', key: 'textSize' } as const, START.textSize)
const signIn = atom({ plugin: 'cc-docket', key: 'signIn' } as const, START.signIn)
const serverWarning = atom({ plugin: 'cc-docket', key: 'serverWarning' } as const, START.serverWarning)
const serverStatus = atom({ plugin: 'cc-docket', key: 'serverStatus' } as const, START.serverStatus)
const toSend = atom({ plugin: 'cc-docket', key: 'toSend' } as const, START.toSend)
const pendingDevices = atom({ plugin: 'cc-docket', key: 'pendingDevices' } as const, START.pendingDevices)
const unlistedDevices = atom({ plugin: 'cc-docket', key: 'unlistedDevices' } as const, START.unlistedDevices)

/** The boxes there is something to show in, in the order they stand. */
export async function drawServerBoxes($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Button, Link, Text } = $.ui.resolve(e)
  const big = await read($, textSize)
  const z = (step: Step = 'body') => enlarged(step, big)
  const signing = await read($, signIn)
  // Each session keeps its own list of devices waiting for trust; one trusted
  // or turned away in another session is hidden here at once, not after
  // this session's next look. With none waiting the store isn't read: this
  // runs at every keystroke.
  const untrusted = await read($, pendingDevices)
  const settledDevices = untrusted.length === 0
    ? new Set<string>()
    : await readDevices($).then(
        async trusted => new Set([...Object.keys(trusted), ...(await readRefused($))]),
        () => new Set<string>(),
      )
  const waitingDevices = untrusted.filter(one => !settledDevices.has(one.fingerprint))
  const goneDevices = await read($, unlistedDevices)
  const trustedNow = goneDevices.length === 0 ? {} : await readDevices($)

  // Signing in to a server: the code to enter, then what came of it. The key
  // is shown here only when CC-Docket couldn't store it, for pasting: this
  // pane is the one place it appears.
  const host = signing.url.replace(/^https?:\/\//, '')
  const signInBox = signing.state !== 'idle' && (
    <Box key="sign-in" flexDirection="column" gap={1} borderStyle="round" borderColor="permission" paddingX={1}>
      <Text size={z()} weight="semibold">Signing in to {host || 'your server'}</Text>
      {signing.state === 'waiting' && (
        <Text size={z()}>
          Open <Link href={signing.verificationUri}>{signing.verificationUri}</Link> and enter{' '}
          <Text weight="semibold">{signing.userCode}</Text>, then approve it there. Waiting for you.
        </Text>
      )}
      {signing.state === 'storing' && <Text size={z()}>Approved. Storing the key in CC-Docket's settings.</Text>}
      {signing.state === 'done' && (
        <Text size={z()}>
          Signed in. The key is stored in CC-Docket's settings. Run /reload-plugins to connect.
        </Text>
      )}
      {signing.state === 'paste' && (
        <Box flexDirection="column" gap={1}>
          {connection.keyToPaste === '' ? (
            <Text size={z()}>
              The key was shown here until CC-Docket reloaded, and is no longer kept. Sign in again with /docket server connect.
            </Text>
          ) : (
            <Box flexDirection="column" gap={1}>
              <Text size={z()}>
                Signed in, but CC-Docket couldn't store the address and key itself{signing.detail === '' ? '' : ` (${signing.detail})`}.
                Put both in CC-Docket's settings: /plugin, then CC-Docket. Then press the button below and run /reload-plugins.
              </Text>
              <Text key="sign-in-url" size={z()}>Server address: {signing.url}</Text>
              <Text key="sign-in-key" size={z()} weight="semibold">Server key: {connection.keyToPaste}</Text>
              <Text size={z('footnote')} dimColor>
                Shown only here. Don't paste it into the chat.
              </Text>
            </Box>
          )}
        </Box>
      )}
      {signing.state === 'failed' && <Text size={z()} color="error">Not signed in: {signing.detail}</Text>}
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {signing.state === 'waiting' ? (
          <Button key="sign-in-cancel" label="Cancel" onPress={() => cancelSignIn($)} />
        ) : (
          <Button
            key="sign-in-close"
            label={signing.state === 'paste' && connection.keyToPaste !== '' ? "I've pasted them" : 'Close'}
            onPress={() => (signing.state === 'paste' && connection.keyToPaste !== '' ? pastedSignIn($) : cancelSignIn($))}
          />
        )}
      </Box>
    </Box>
  )
  // A device signed an answer this computer doesn't trust yet: its
  // fingerprint, to compare with the one the device shows, and the choice.
  const devicesBox = waitingDevices.length > 0 && (
    <Box key="devices" flexDirection="column" gap={1} borderStyle="round" borderColor="permission" paddingX={1}>
      <Text size={z()} weight="semibold">
        {waitingDevices.every(one => one.isForFeedback === true)
          ? waitingDevices.length === 1 ? 'A reading app comments on documents here' : `${waitingDevices.length} reading apps comment on documents here`
          : waitingDevices.length === 1 ? 'A device wants to answer here' : `${waitingDevices.length} devices want to answer here`}
      </Text>
      <Text size={z()}>
        {waitingDevices.every(one => one.isForFeedback === true)
          ? 'Until you trust it, Claude takes what it sends as remarks, never as your request.'
          : 'Its answers wait here, unapplied, until you trust it.'} Trust it only if the fingerprint matches the one the device
        shows (Eponine's page, under Keys).
      </Text>
      {waitingDevices.map(device => (
        <Box key={`device-${device.fingerprint}`} flexDirection="column" gap={1}>
          <Text size={z()}>
            {deviceName(device)}: <Text weight="semibold">{device.fingerprint}</Text>
            {device.waiting > 0 && <Text dimColor>{waitingNote(device.waiting)}</Text>}
          </Text>
          <Text size={z('footnote')} dimColor>{countsAs(device)}</Text>
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            <Button key={`device-trust-${device.fingerprint}`} label="Trust it" onPress={() => trustDevice($, device.fingerprint).catch(() => undefined)} />
            <Button key={`device-forget-${device.fingerprint}`} label="Not mine" variant="secondary" onPress={() => forgetDevice($, device.fingerprint).catch(() => undefined)} />
          </Box>
        </Box>
      ))}
    </Box>
  )
  // Trusted devices the server stopped listing: the person decides.
  const goneBox = goneDevices.length > 0 && (
    <Box key="gone-devices" flexDirection="column" gap={1} borderStyle="round" borderDimColor paddingX={1}>
      <Text size={z()}>
        Your server no longer lists {goneDevices.length === 1 ? 'a device' : `${goneDevices.length} devices`} you trust here
        (its key was revoked, or a project is no longer shared). Untrust it, unless you know why.
      </Text>
      {goneDevices.map(fingerprint => (
        <Box key={`gone-${fingerprint}`} flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
          <Text size={z()}>
            {trustedNow[fingerprint] === undefined ? 'A device' : deviceName(trustedNow[fingerprint])}: {fingerprint}
          </Text>
          <Button key={`gone-untrust-${fingerprint}`} label="Untrust" onPress={() => forgetDevice($, fingerprint).catch(() => undefined)} />
          <Button key={`gone-keep-${fingerprint}`} label="Keep" variant="secondary" onPress={() => keepDevice($, fingerprint).catch(() => undefined)} />
        </Box>
      ))}
    </Box>
  )

  const warning = await read($, serverWarning)
  const warningBox = warning !== '' && (
    <Box key="server-warning" flexDirection="column" gap={1} borderStyle="round" borderColor="error" paddingX={1}>
      <Text size={z()}>{warning}</Text>
      <Box flexDirection="row">
        <Button key="server-warning-close" label="Close" onPress={() => update($, serverWarning, () => '', { lasts: 'transcript' })} />
      </Box>
    </Box>
  )

  // Proposed by Claude, and nobody else sees them until the person sends them
  // from the server's page. Not said while the link is down: it may be old.
  const drafts = (await read($, serverStatus)).state === 'on' ? await read($, toSend) : 0
  const toSendLine = drafts > 0 && connection.config !== undefined && (
    <Text size={z('footnote')} dimColor>
      {count(drafts, 'stakeholder question')} to send:{' '}
      <Link href={`${connection.config.url}/docket`}>open the server's page</Link>
    </Text>
  )

  return [warningBox, signInBox, devicesBox, goneBox, toSendLine].filter(box => box !== false)
}
