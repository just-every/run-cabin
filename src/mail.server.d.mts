import type { MailSender } from './modules/operator-auth/index.mjs'
import type { Bindings } from './auth.server'
export function operatorMail(env: Bindings): MailSender | undefined
/** Whom this installation's sign-in mail reaches. Empty where it reaches everybody. */
export function operatorMailHooks(env: Bindings): { beforeMagicLink?(input: { email: string }): boolean; mailReaches?(input: { email: string }): boolean }
/** A demo and a local copy accept a message and send nothing. */
export function silentMail(env: Bindings): boolean
/** Whether sign-in mail from this Cabin reaches people other than the owner. */
export function teamMail(env: Bindings): boolean
