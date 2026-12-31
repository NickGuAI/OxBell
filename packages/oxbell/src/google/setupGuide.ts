/** Offline guidance: these links never select an account or change a project. */
export const GOOGLE_SETUP_DOC = 'https://developers.google.com/workspace/guides/workspace-cli';
export const GOOGLE_SERVICES = [
  'drive.googleapis.com', 'drivemcp.googleapis.com',
  'docs.googleapis.com', 'docsmcp.googleapis.com',
  'sheets.googleapis.com', 'sheetsmcp.googleapis.com', 'people.googleapis.com',
] as const;

export function googleConsoleSteps(project?: string) {
  if (project !== undefined && !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project)) throw new Error('Use a Google Cloud project ID (6–30 lowercase letters, digits or hyphens).');
  const query = project ? `?project=${encodeURIComponent(project)}` : '';
  return [
    { title: 'Select your project', url: `https://console.cloud.google.com/home/dashboard${query}`, instruction: 'Choose the project that owns your OAuth client. You control the account and project selection.' },
    ...GOOGLE_SERVICES.map(service => ({ title: service, url: `https://console.cloud.google.com/apis/library/${service}${query}`, instruction: 'Check the selected project, then enable this service yourself if needed.' })),
    { title: 'OAuth audience', url: `https://console.cloud.google.com/auth/audience${query}`, instruction: 'Configure the consent screen. For an External testing app, add your own account as a test user. Follow your organization policy.' },
    { title: 'Desktop OAuth client', url: `https://console.cloud.google.com/auth/clients${query}`, instruction: 'Create or review a Desktop app client with “Use this client for an AI-powered agent” selected. Download its JSON yourself; keep it private.' },
  ];
}

export function googleSetupGuide(project?: string): string {
  const steps = googleConsoleSteps(project);
  return [
    'Google Cloud project → product + MCP services → Desktop OAuth client → browser consent → Hub',
    'OxBell uses the official @googleworkspace/gwscli package and gwscli executable; gws is a different tool.',
    'Install: npm install --global @googleworkspace/gwscli (Node.js 22+). For Node.js 20, use the official binary installation guide.',
    ...steps.map((step, index) => `${index + 1}. ${step.title}: ${step.url}\n   ${step.instruction}`),
    'Then run: oxbell setup --credentials /path/to/client_secret.json',
    'Google auth setup replaces the configured OAuth client and prior tokens only after your terminal confirmation. Existing working sign-in is reused.',
    'Check without writing to Google: oxbell google doctor [--account EMAIL] [--file DOCUMENT_ID] [--json]',
    'Optional browser guide: oxbell google console --project PROJECT_ID (prints instructions; --open requires locally installed Stagehand 4 and Chrome).',
    `Official setup and personal-mode option: ${GOOGLE_SETUP_DOC}`,
  ].join('\n');
}
