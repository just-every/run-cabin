import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const source = new URL('../agent-surface.json', import.meta.url)
export const catalogueFile = new URL('../docs/agents.md', import.meta.url)

export function renderCatalogue({ specialist, tools, resources }) {
  const rows = tools.map(tool => {
    const effect = tool.readOnly ? 'Read' : tool.scope === 'drafts:write' ? 'Prepare draft' : tool.scope === 'money:write' ? 'Move guest money' : 'Change records'
    return '| ' + ['`' + tool.name + '`', '`' + tool.scope + '`', effect, tool.classes.join(', '), tool.clauses.join(', ')].join(' | ') + ' |'
  })
  return [
    '<!-- Generated from agent-surface.json by node scripts/agent-catalogue.mjs. -->',
    '',
    '## Connect to Cabin',
    '',
    'The MCP endpoint is `/mcp`. Use its protected-resource metadata to find the authorization server, then connect with an admitted Business bearer token. [Company agent access](/docs/company-agent-door) explains pairing, consent and review.',
    '',
    'Cabin’s specialist is a ' + specialist + '. Access follows company policy and the sponsor’s current native role. Each tool runs the command a person’s screen runs; company policy decides which calls wait for a person.',
    '',
    '## Tools',
    '',
    '| Tool | Scope | Effect | Data classes | Contract clauses |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
    '## Resources',
    '',
    ...resources.map(uri => '- `' + uri + '`'),
    '',
  ].join('\n')
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  writeFileSync(catalogueFile, renderCatalogue(JSON.parse(readFileSync(source, 'utf8'))))
}
