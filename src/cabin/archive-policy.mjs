import { exportRow } from './archive/transform.mjs'
import { validateStaged } from './archive/validate.mjs'
// Base archives include operational records, immutable photo bytes, approvals,
// move-in plans and journals. Sessions, invitation links, bearer keys, the keys of the
// owner's own agents and one-time Opens from the Business stay local.
export default {
 exportRow, validateStaged,
 product: 'holiday/cabin',
 includeTables: ['cb_verifications','oa_operators', 'oa_bootstrap', 'oa_invitation_cancellations', 'oa_auth_audit'],
 excludeTables: ['rer_first_run','cb_1099_payments','cb_1099_reviews','cb_1099_exports','cb_agent_people','agent_door_state','agent_door_agents','agent_door_calls','agent_door_usage','agent_door_installer_grants','oa_business_opens','bs_settings','bs_team','cb_qbo_catalog','cb_qbo_app','cb_qbo_connection','cb_qbo_oauth','cb_guest_challenges','cb_guest_sessions','cb_guest_limits','cb_agent_keys','cb_reservation_api_credentials', 'cb_owner_links', 'cb_owner_sessions', 'cb_finance_connections','cb_direct_provider','cb_provider_security'],
 replaceableTables: ['cb_meta'],
 requiredConfiguration: ['OWNER_EMAIL','SESSION_SECRET','SETUP_TOKEN','AUTH_ORIGIN','MAIL_PROVIDER','MAIL_FROM'],
}
