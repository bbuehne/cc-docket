// The settings, opened from the pane's header.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderInput } from 'claude-code'
import { RELEASES } from './commands'
import { enlarged, setOff, sweep } from './settings'
import type { Step } from './settings'
import { SETTINGS, choose, chosen } from './settings-table'
import type { Setting, SettingKey } from './settings-table'
import { START } from './start'
import { VERSION } from './version'

// The session's state read or written here. Each file has to name its own.
const textSize = atom({ plugin: 'cc-docket', key: 'textSize' } as const, START.textSize)
const isOff = atom({ plugin: 'cc-docket', key: 'isOff' } as const, START.isOff)
const isSettingsOpen = atom({ plugin: 'cc-docket', key: 'isSettingsOpen' } as const, START.isSettingsOpen)

async function press($: EngineInterface, key: SettingKey, value: string): Promise<void> {
  if (!(await choose($, key, value))) {
    $.ui.toast('The new level will reach Claude with your next prompt.')
  }
}

/** One setting: its title, a button for each choice, and what the present one means. */
async function drawSetting($: EngineInterface, e: RenderInput<'Pane'>, setting: Setting & { key: SettingKey }) {
  const { Box, Button, Text } = $.ui.resolve(e)
  const big = await read($, textSize)
  const present = await chosen($, setting.key)

  return (
    <Box key={`setting-${setting.key}`} flexDirection="column" gap={1}>
      <Text size={enlarged('body', big)} weight="semibold">{setting.title}</Text>
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {setting.choices.map(one => (
          <Button
            key={`${setting.key}-${one.value}`}
            label={one.label}
            variant={one.value === present ? 'primary' : 'secondary'}
            onPress={() => press($, setting.key, one.value)}
          />
        ))}
      </Box>
      <Text dimColor size={enlarged('footnote', big)}>
        {setting.choices.find(one => one.value === present)?.help ?? ''}
      </Text>
    </Box>
  )
}

/** The panel. `layout` says how wide the pane is, for the line at its foot. */
export async function drawSettings($: EngineInterface, e: RenderInput<'Pane'>, layout: string) {
  const { Box, Button, Link, Text } = $.ui.resolve(e)
  const big = await read($, textSize)
  const z = (step: Step = 'body') => enlarged(step, big)
  const off = await read($, isOff)
  const shown = SETTINGS.filter((one: Setting) => one.isForTerminal !== true || e.surface === 'terminal')
  const rows = []

  for (const one of shown) {
    rows.push(await drawSetting($, e, one))
  }

  return (
    <Box
      key="settings"
      flexDirection="column"
      gap={1}
      borderStyle="round"
      borderDimColor
      paddingX={1}
    >
      <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
        <Text size={z()} weight="semibold">CC-Docket</Text>
        <Button
          key="switch-on"
          label="On"
          variant={off ? 'secondary' : 'primary'}
          onPress={() => setOff($, false)}
        />
        <Button
          key="switch-off"
          label="Off"
          variant={off ? 'primary' : 'secondary'}
          onPress={() => setOff($, true)}
        />
      </Box>
      <Text dimColor size={z('footnote')}>
        {off
          ? 'Off: Claude asks in chat. Questions already here can still be answered.'
          : 'On: Claude parks questions here and keeps working.'}
      </Text>
      {rows}
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        <Button
          key="sweep-settings"
          label="Check for open questions"
          onPress={() => sweep($)}
        />
        <Button
          key="settings-done"
          label="Done"
          dimColor
          onPress={() => update($, isSettingsOpen, () => false)}
        />
      </Box>
      <Text dimColor size={z('caption')}>
        CC-Docket {VERSION} · Pane width: {layout}
      </Text>
      {/* CC-Docket never looks for a newer version itself, so it can't say
          whether this is the newest: the link is how the person finds out. */}
      <Link href={RELEASES}>See the latest release on GitHub</Link>
    </Box>
  )
}
