If you already use an AI agent or a script, Cabin can give it a token to prepare work for you: calendar reviews, turnover assignments and owner statements. A person always approves each exact draft; the agent can never approve, complete a job or change your team.

## Let your own assistant in

If your assistant speaks MCP, give it a key. You need no Business account.

1. As the owner, open **Agent access** and choose **Make or stop a key**.
2. Name the key and choose what it opens. **Look only** reads your records. **Look and work** also does the jobs of a rental month, such as closing a month or asking to refund a guest.
3. Copy the key. It is shown once and never again.

Your agent policy decides what it does by itself and what waits for you. Until you have a policy, money always waits. So does the first owner statement and the first automatic guest message: say yes to that one only, or let later ones go too. You take a lasting yes back under **Agents**. Other changes, such as prices and booking pages, happen at once. Pause applies to it too. To end it, choose **Stop** beside the key. Its next call is refused. If this Cabin was linked to a Business and that link was ended, no key works here, whenever it was made.

## Create a token

The preparation token below is for scripts that call Cabin's own command address.

1. As the owner, open **Agent access**.
2. Under **Create an agent credential**, give it an **Agent label**, such as "Operations assistant", and choose **Create preparation token**.
3. Copy the token from the notice straight into your agent's private configuration. It is shown once and never again.

A token lasts 30 days. Cabin stores only a fingerprint of it.

## Connect your agent

The agent sends the token as a bearer header to two addresses on your installation:

```http
GET /api/cabin/agent/context
POST /api/cabin/agent/command
Authorization: Bearer TOKEN
```

It may run three commands, each of which prepares a draft:

| Command | What it prepares |
| --- | --- |
| `calendar.prepare` | A calendar review from a channel's calendar file. |
| `turnover.prepare` | A turnover with a cleaner and checklist for an approved booking. |
| `statement.prepare` | An owner statement draft for a home and month. |

The inputs for each are in the [Command reference](/docs/commands). Drafts appear in the app beside your own, for you or a manager to approve.

In a Cabin linked to a Business you can turn off calendar files and payouts that agents bring in, under **Records coming in** at `/agents`. `calendar.prepare` then answers 403 until you turn it on again. Your own uploads are not affected.

## When agents are paused or stopped

**Pause** at `/agents` and **Stop all agent work** in your Business hold these tokens too, whenever they were made. All three commands answer 403 and say why, and nothing is saved. Both keep the link to your Business. After **Resume** in the same place the same token works again. Your own preparation in the app goes on.

Ending the link between your Business and this Cabin is something else: it ends every token made before it for good. **Let Cabin's AI go on** in the Inbox is only for a link that was ended, and does not bring the tokens back. If you still want a script of your own to work here, create a new token under **Agent access**.

A token that is held or ended in these ways can still read `/api/cabin/agent/context`. To end that too, revoke it.

## Revoke a token

Under **Credentials**, choose **Revoke agent access**. The token stops working on its next request. **Approval history** lists the approvals people have made, with who approved what and when.

Company agents use the [shared agent door](/docs/company-agent-door). Its current
bounded registry and local-key scopes are documented separately from this
legacy draft-key door.
