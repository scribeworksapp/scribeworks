import { ADMIN_PEOPLE, AGENT_ACTIVITY, AGENTS, CONSENT_READY } from './sample/admin';
import { scene } from './scene';

scene({
  name: 'mcp-connect',
  route: '/settings/agents',
  api: { '/api/admin/people': ADMIN_PEOPLE, '/api/agents': AGENTS },
  height: 652,
  ready: 'Cursor',
});

scene({
  name: 'mcp-consent',
  route: '/oauth/consent?request=r1',
  api: { '/api/oauth/consent/r1': CONSENT_READY },
  height: 770,
  ready: 'Allow',
});

scene({
  name: 'mcp-activity',
  route: '/settings/agents/activity',
  api: { '/api/agents/activity': AGENT_ACTIVITY },
  height: 470,
  ready: 'get_transcript',
});
