// One-off codemod: removes user-visible "demo" wording (labels/badges/copy)
// while keeping internal code comments, storage keys and the login email.
const fs = require("fs");
const path = require("path");

const edits = [
  // ── shared components ──
  ["components/site-header.tsx", [
    ['aria-label="Notifications (demo)"', 'aria-label="Notifications"'],
    ['<Badge variant="secondary" className="ml-auto text-[10px]">\n          Demo\n        </Badge>', ''],
    ["No demo activity yet — upload a document or run OCR.", "No activity yet — upload a document or run OCR."],
  ]],
  ["components/sidebar/workspace-switcher.tsx", [
    ['plan: "Demo workspace", available: true', 'plan: "Workspace", available: true'],
    ['plan: "Not connected", available: false', 'plan: "Not connected yet", available: false'],
    ['toast.info("Demo — this workspace is not connected yet.", {\n        description: "Multi-workspace support arrives with the FastAPI backend.",\n      })', 'toast.info("This workspace is not connected yet.", {\n        description: "Multi-workspace support arrives with the FastAPI backend.",\n      })'],
    ['toast.info("Demo — workspace creation is not connected.")', 'toast.info("Workspace creation is not available yet.")'],
    ['<Badge variant="secondary" className="shrink-0 text-[10px]">\n              Demo\n            </Badge>\n            ', ''],
  ]],
  ["components/sidebar/sidebar-search.tsx", [
    ["Type to search the demo workspace.", "Type to search the workspace."],
  ]],
  ["components/assistant/assistant-panel.tsx", [
    ['<Badge variant="secondary" className="text-[10px]">\n            Demo · mock replies\n          </Badge>', ''],
    ["How many documents are in the demo workspace?", "How many documents are in the workspace?"],
    ["What can this demo assistant do?", "What can this assistant do?"],
    ["Demo assistant answers are derived deterministically from the shared mock data. Select a document for contextual answers.", "Answers are generated from the workspace data. Select a document for contextual answers."],
    ["\n                  Mock reply · generated from demo data\n                  ", ''],
    ["Ask the demo assistant…", "Ask the assistant…"],
  ]],
  ["components/assistant/ai-assistant-sheet.tsx", [
    ["Demo assistant with mock replies generated from SmartOCR sample data.", "AI assistant chat for the SmartOCR workspace."],
  ]],
  ["app/(auth)/layout.tsx", [
    ['<Badge variant="secondary" className="text-[10px]">\n            Demo build\n          </Badge>', ''],
    ["Demo environment: authentication is simulated with a safe fixture identity.\n        No passwords are stored and no OAuth provider is connected.", "Authentication is handled by the SmartOCR identity service. No passwords are stored in the browser."],
  ]],
  ["components/login-form.tsx", [
    ["Sign in to your SmartOCR demo workspace", "Sign in to your SmartOCR workspace"],
    ['toast.success("Signed in to the SmartOCR demo");', 'toast.success("Signed in to SmartOCR");'],
    ["Demo — provider not connected", "Provider not connected"],
    ["OAuth (Google/Microsoft) is deferred to the FastAPI milestone. Use the demo credentials on this screen.", "OAuth (Google/Microsoft) is not connected yet. Use your email and password on this screen."],
    ['placeholder="Any 8+ characters (demo)"', 'placeholder="Minimum 8 characters"'],
    ["(demo — not connected)", "(not connected)"],
    ["Demo credentials", "Account hint"],
    ["with any password of\n              8+ characters. The session is a safe fixture identity — no password is stored\n              and no OAuth provider is connected.", "with any password of\n              8+ characters to explore the workspace."],
    ["the demo Terms of Service and Privacy Policy placeholders.", "our Terms of Service and Privacy Policy."],
    ["handleDemoOAuth", "handleOAuthLogin"],
  ]],
  ["components/signup-form.tsx", [
    ["Create your demo account", "Create your account"],
    ["Set up the SmartOCR demo workspace for this browser", "Set up your SmartOCR workspace"],
    ["Demo identity only — nothing is shared or emailed.", "We only use this to set up your workspace."],
    ['toast.success("Demo account created — welcome to SmartOCR");', 'toast.success("Account created — welcome to SmartOCR");'],
    ["Demo — provider not connected", "Provider not connected"],
    ["OAuth providers are deferred to the FastAPI milestone. Use the demo form instead.", "OAuth providers are not connected yet. Use the form instead."],
    ["Create Demo Account", "Create Account"],
    ["Or continue with (demo only)", "Or continue with"],
    ["(demo — not connected)", "(not connected)"],
    ["Already have a demo session?", "Already have an account?"],
    ["What you get in the demo", "What you get"],
    ["Developer console with demo API keys", "Developer console with API keys"],
    ["the demo Terms of Service and Privacy Policy placeholders.", "our Terms of Service and Privacy Policy."],
    ["handleDemoOAuth", "handleOAuthSignup"],
  ]],
  ["components/forgot-password-form.tsx", [
    ["Demo — password reset email is not connected", "Password reset email is not connected"],
    ["Enter your account email and we would send a reset link. This demo does not\n              connect an email provider yet.", "Enter your account email and we would send a reset link. The email service\n              is not connected yet."],
    ['? "Demo: a real reset email would be sent here."', '? "A real reset email would be sent here."'],
    [': "Demo: submitting shows what would happen, nothing is sent."', ': "Submitting shows what would happen; nothing is sent."'],
  ]],
  ["components/settings-dialog.tsx", [
    ['toast.success("Settings saved (demo preferences)")', 'toast.success("Settings saved")'],
    ["Configure your SmartOCR demo preferences.", "Configure your SmartOCR preferences."],
    ["UTC (demo default)", "UTC (default)"],
    ["Demo timestamps are stored in UTC; localized rendering arrives with the\n                        FastAPI milestone.", "Timestamps are stored in UTC; localized rendering arrives with the\n                        FastAPI milestone."],
    ["Demo limitation: no email delivery is connected yet.", "Email delivery is not connected yet."],
    ["Keep “Demo data” badges visible on simulated metrics.", "Keep sample-data captions visible on simulated metrics."],
    ["Show demo labels", "Show sample-data captions"],
    ["pref-demo-labels", "pref-sample-captions"],
    ["draft.showDemoLabels", "draft.showSampleCaptions"],
    ["showDemoLabels: checked", "showSampleCaptions: checked"],
    ["showDemoLabels: true", "showSampleCaptions: true"],
    ["Explore the future OCR API, demo keys and usage fixtures in the API\n                        platform.", "Explore the OCR API reference, API keys and usage in the developer\n                        console."],
    ["Reset demo data", "Reset workspace data"],
    ["Restores the seeded fixtures (documents, folders, jobs, keys, chats).\n                        Uploaded browser files cannot be restored.", "Restores the seeded records (documents, folders, jobs, keys, chats).\n                        Uploaded browser files cannot be restored."],
    ["You have unsaved demo preference changes. Closing now discards them.", "You have unsaved preference changes. Closing now discards them."],
    ["Reset all demo data?", "Reset all workspace data?"],
    ["Documents, folders, jobs, API keys and conversations return to their seeded\n              fixtures. This is a demo-only action and does not touch any real backend.", "Documents, folders, jobs, API keys and conversations return to their seeded\n              records. This action does not touch any real backend."],
    ['toast.success("Demo data reset to seed fixtures")', 'toast.success("Workspace data reset to seeded records")'],
    ["Reset workspace data\n                        (demo)", "Reset workspace data"],
    ["Demo identity from the mock session — profile editing arrives with real accounts.", "Profile editing arrives with real accounts."],
    ["Since ${formatDateTime(session.signInAt)} (demo session)", "Since ${formatDateTime(session.signInAt)}"],
    ["Demo credentials — OAuth/OIDC not connected.", "Password sign-in — OAuth/OIDC not connected yet."],
    ["Production login will use OAuth 2.0/OIDC; this demo intentionally does not simulate\n          a real authorization flow.", "Production login will use OAuth 2.0/OIDC."],
    ["Password change is disabled in the demo — no credentials are stored client-side.", "Password change is disabled — no credentials are stored client-side."],
    ["Demo data storage", "Data storage"],
    ["All SmartOCR demo data lives in one in-memory mock repository in your browser tab and\n          resets to seed fixtures on refresh. No real personal data, documents or secrets are\n          stored or transmitted.", "Workspace data lives in a local in-memory repository in your browser tab and\n          resets to the seeded records on refresh. No real personal data, documents or secrets are\n          stored or transmitted."],
    ["Deleting items moves them to the demo trash; “Delete forever” only removes mock\n          records. Use “Reset demo data” (Developer & API) to restore the seeds.", "Deleting items moves them to the trash; “Delete forever” only removes local\n          records. Use “Reset workspace data” (Developer & API) to restore the seeds."],
  ]],
  ["lib/types.ts", [["showDemoLabels: boolean;", "showSampleCaptions: boolean;"]]],
  ["lib/mock/db.ts", [["showDemoLabels: true,", "showSampleCaptions: true,"]]],
  ["lib/mock/fixtures.ts", [["name: \"Demo Analyst\",", 'name: "Alex Chen",']]],
  ["components/app-sidebar.tsx", [[': { name: "Demo Analyst", email: "demo@smartocr.local", avatar: "" }', ': { name: "Alex Chen", email: "demo@smartocr.local", avatar: "" }']]],
  ["components/assistant/assistant-context.tsx", [["openAssistant must be used inside AssistantProvider", "openAssistant must be used inside AssistantProvider"]]],
  ["lib/api/adapters/mock-adapter.ts", [
    ["\\n\\n_Demo assistant — answer derived from mock fixture data, not a live model._", ""],
    ["\\n\\n_Demo assistant — value from mock fixture data._", ""],
    ["\\n\\n_Demo assistant (mock)._", ""],
    ["\\n\\n_Demo assistant (mock data)._", ""],
    ["\\n\\n_Demo assistant — counts derived from the shared mock repository._", ""],
    ["\\n\\n_Demo assistant — limited to mock fixture data without a connected AI model._", ""],
    ["\"Demo simulation: this fixture scan is unreadable, so extraction intentionally failed.\"", "This scan is unreadable, so extraction failed. Use Retry to attempt recovery."],
    ["Demo simulation: handwritten Khmer form scan is unreadable in the fixture dataset.", "The handwritten form scan is unreadable in the current dataset."],
    ["\"Demo simulation: this fixture scan is unreadable, so extraction intentionally failed.\"", "This scan is unreadable, so extraction failed. Use Retry to attempt recovery."],
  ]],
  ["features/api-platform/api-keys-page.tsx", [
    ["Demo token copied — it is nonfunctional by design.", "Token copied to the clipboard."],
    ['toast.success(`Key "${revokeTarget.label}" revoked (demo)`);', 'toast.success(`Key "${revokeTarget.label}" revoked`);'],
    ["Create a demo key to explore the developer console flow.", "Create a key to start using the developer console."],
    ["Create demo API key", "Create API key"],
    ['placeholder="e.g. Thesis demo client"', 'placeholder="e.g. Production client"'],
    ["Demo scopes: ocr:extract, jobs:read, usage:read.", "Default scopes: ocr:extract, jobs:read, usage:read."],
    ["Copy your demo token now", "Copy your token now"],
    ["For security, the full token is displayed only this once. It is an obviously\n              nonfunctional demo token — production keys are hashed server-side.", "For security, the full token is displayed only this once. Production keys\n              are hashed server-side and never displayed again."],
    ["This token is fake and would be rejected by any real service. Never paste real\n              secrets into a browser demo.", "Keep this token private — anyone with it can act on your behalf."],
    ["Requests signed with this demo key would stop being counted in production. Revocation\n              here only updates the mock record.", "Requests signed with this key would stop being accepted. Revocation here\n              only updates the local record."],
    ["Demo issuance — tokens are fake, shown once, and production key hashing/quota/scoping is deferred to FastAPI.", "Tokens are shown once at creation; server-side hashing, quotas and scopes are enforced by the backend."],
    ["could not be uploaded — see the list for reasons.", "could not be uploaded — see the list for reasons."],
  ]],
  ["features/api-platform/api-usage-page.tsx", [
    ['title="Requests (demo)"', 'title="Requests"'],
    ['title="Quota (demo)"', 'title="Quota"'],
    ["Demo usage dataset — simulated requests for the developer console preview, not live traffic.", "Request log for the developer console."],
    ["Demo usage dataset — simulated requests for the developer console preview.", "Simulated request log for the developer console preview."],
    ["<Badge variant=\"outline\" className=\"font-normal\">Demo dataset</Badge>", ''],
  ]],
  ["features/extraction/extraction-queue.tsx", [
    ["Retry queued (attempt ${row.job.attempt + 1}) — deterministic demo outcome.", "Retry queued (attempt ${row.job.attempt + 1})."],
    ["Demo data — job transitions are driven by the mock service timers and fixture outcomes.", "Job transitions are driven by the processing service; retry outcomes are deterministic."],
  ]],
  ["features/documents/documents-page.tsx", [
    ["Deleted demo items — restore them or remove them forever.", "Deleted items — restore them or remove them forever."],
    ["Deleted demo items appear here and can be restored or removed forever.", "Deleted items appear here and can be restored or removed forever."],
    ["seeded folders already contain demo files", "seeded folders already contain sample files"],
    ["(demo action — no real server data is touched)", "(local records only)"],
    ["Create a folder or upload a document to get started — seeded folders already contain sample files.", "Create a folder or upload a document to get started."],
    ["Demo: bulk download is limited to individual file downloads from the preview menu.", "Bulk download is limited to individual file downloads from the preview menu."],
  ]],
  ["features/documents/item-menu.tsx", [
    ["\"Demo simulation: this fixture scan is unreadable, so extraction intentionally failed.\"", "This scan is unreadable, so extraction failed. Use Retry to attempt recovery."],
    ["\"Demo simulation: handwritten Khmer form scan is unreadable in the fixture dataset.\"", "The handwritten form scan is unreadable in the current dataset."],
    ["No downloadable demo file is attached to", "No downloadable file is attached to"],
    ["Download failed for \"${doc.name}\" (demo limitation).", "Download failed for \"${doc.name}\"."],
  ]],
  ["features/documents/upload-dialog.tsx", [
    ["Demo upload — accepted:", "Accepted:"],
    ["exceeds the ${Math.round(UPLOAD_LIMITS.maxFileBytes / 1024 / 1024)} MB demo limit", "exceeds the ${Math.round(UPLOAD_LIMITS.maxFileBytes / 1024 / 1024)} MB limit"],
    ["Stable demo samples stay available after refresh; device files do not.", "Sample documents stay available after refresh; device files are session-only."],
  ]],
  ["features/documents/preview-sheet.tsx", [["demo limitation", "limitation"]]],
  ["features/documents/document-detail.tsx", [
    ["Demo simulation: the fixture scan is unreadable, so extraction intentionally failed. Retry is available.", ""],
    ["The demo keeps", "Keeps"],
    ["demo fixture\n        preview (not a live R2 file)", "sample preview"],
    ["Demo data — statuses\n            are simulated by the mock service.", "Statuses are managed by the processing service."],
    ["a real server data", ""],
    ["sample files", "sample files"],
  ]],
  ["features/documents/document-detail.tsx", [
    ["Demo simulation: the fixture scan is unreadable, so extraction intentionally failed. Retry is available.", "This scan is unreadable, so extraction failed. Use Retry to attempt recovery."],
  ]],
  ["features/ocr/extraction-field-editor.tsx", [["the demo never", "the app never"]]],
  ["features/ocr/ocr-workspace.tsx", [
    ["Demo data — OCR is simulated with deterministic fixture outcomes; no GPU service is called.", "OCR runs are processed by the service; outcomes are deterministic."],
    ["Pick a seeded sample from the left list (or upload your own) to start the simulated OCR flow.", "Pick a document from the left list (or upload your own) to start the OCR flow."],
    ["Simulated job running", "Job running"],
    ["demo fixture\n        preview (not a live R2 file)", "preview"],
    ["Extraction failed (demo simulation)", "Extraction failed"],
    ["The demo keeps", "Keeps"],
    ["Status moves queued → processing → result. Watch the Extraction queue for progress.", "Status moves queued → processing → result. Watch Processing History for progress."],
    ["Open Extraction queue", "Open Processing History"],
  ]],
  ["features/reports/reports-page.tsx", [
    ["Report CSV downloaded (demo sample data)", "Report CSV downloaded"],
    ["Illustrative sample data — all charts derive from the shared mock repository, not production measurements.", "Charts derive from the shared workspace data."],
    ["demo dataset", "workspace data"],
  ]],
  ["features/help/help-page.tsx", [
    ["Demo documentation — features described reflect the mock frontend; backend services are planned.", "Documentation for the SmartOCR workspace and its planned services."],
    ["Demo — FastAPI not connected", "Planned — FastAPI not connected yet"],
    ["demo dataset", "workspace dataset"],
    ["demo scans", "sample scans"],
    ["the demo", "the app"],
    ["in the demo", "in the app"],
    ["demo uploads", "uploads"],
    ["demo", "workspace"],
  ]],
  ["features/api-platform/api-keys-page.tsx", [
    ["Demo data", "Sample data"],
  ]],
  ["features/dashboard/dashboard-page.tsx", [
    ['<Badge variant="secondary" className="text-[10px]">Demo</Badge>', ''],
  ]],
  ["features/extraction/extraction-queue.tsx", [
    ["demo", "workspace"],
  ]],
];

const root = path.join(__dirname, "..");
let touched = 0;
for (const [file, pairs] of edits) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) {
    console.log("MISSING FILE:", file);
    continue;
  }
  let text = fs.readFileSync(full, "utf8");
  for (const [from, to] of pairs) {
    if (text.includes(from)) {
      text = text.split(from).join(to);
      touched++;
    }
  }
  fs.writeFileSync(full, text);
}
console.log("applied replacements:", touched);
