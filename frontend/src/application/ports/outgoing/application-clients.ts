import type { AuthClient } from './auth-client.ts';
import type { EventClient } from './event-client.ts';
import type { EventLifecycleClient } from './event-lifecycle-client.ts';
import type { GroupClient } from './group-client.ts';
import type { InvitationClient } from './invitation-client.ts';
import type { RecipientClient } from './recipient-client.ts';

export type ApplicationClients = Readonly<{
  auth: AuthClient;
  groups: GroupClient;
  invitations: InvitationClient;
  events: EventClient;
  lifecycle: EventLifecycleClient;
  recipients: RecipientClient;
}>;
