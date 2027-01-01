const { readConfig, assertProductionConfig } = require("../../foundation/src/config.js");
const { createDatabaseRuntime } = require("../../foundation/src/runtime/database.js");
const { createPostgresAdapter } = require("../../foundation/src/runtime/postgres-adapter.js");
const { ConversationRepository } = require("../data/conversation-repository.js");
const { TaskRepository } = require("../data/task-repository.js");
const { ExecutionRepository } = require("../data/execution-repository.js");
const { ToolRegistry } = require("../tools/registry.js");
const { ConsentRepository } = require("../consent/repository.js");
const { AuditRepository } = require("../audit/repository.js");
const { MemoryRepository } = require("../memory/repository.js");
const { JobRepository } = require("../workers/job-repository.js");
const { AuthoritativeTaskEngine } = require("./authoritative-task-engine.js");
const { AccessControl } = require("../identity/access-control.js");
const { ArtifactRepository } = require("../storage/artifact-repository.js");
const { SyncRepository } = require("../sync/repository.js");
const { createOfflineSyncStatusExecutor, verifyOfflineSyncStatusOutcome } = require("../sync/status-executor.js");
const { ObservabilityRepository } = require("../observability/operations-repository.js");
const { ModelGovernanceRepository } = require("../models/repository.js");
const { OutcomeRepository } = require("../verification/outcome-repository.js");
const { ApplicationRegistry } = require("../apps/registry.js");
const { defaultApplicationManifests } = require("../apps/default-manifests.js");
const { OpenEndedPlanner } = require("../brain/planner.js");
const { AgentService } = require("./agent-service.js");
const { OpenAiPlanningModel } = require("../brain/openai-planning-model.js");
const { RecordRepository } = require("../data/record-repository.js");
const { DocumentRepository } = require("../data/document-repository.js");
const { WorkspaceStateRepository } = require("../apps/workspace-state-repository.js");
const { WorkspaceMigrationRepository } = require("../apps/migration-repository.js");
const { DeviceRepository } = require("../devices/repository.js");
const { NotificationRepository } = require("../notifications/repository.js");
const { DataLifecycleRepository } = require("../security/data-lifecycle-repository.js");
const { ScheduleRepository } = require("../schedules/repository.js");
const { createProviderCatalog } = require("../tools/provider-catalog.js");
const { WorkspaceCutoverPolicy } = require("../apps/cutover-policy.js");
const { DeviceTokenVault } = require("../security/device-token-vault.js");
const { ProductionAcceptanceRepository } = require("../acceptance/repository.js");
const { createObjectStore } = require("../storage/object-store.js");
const { Path2EvidenceRepository } = require("../path2/evidence-repository.js");
const { AutonomyControlRepository } = require("../security/autonomy-control-repository.js");
const { BehaviorSpine } = require("./behavior-spine.js");
const { createPromptTranslator, createReplyTranslator, createDocumentTranslator } = require("../i18n/translate-prompt.js");
const { CapabilityAdapterRegistry } = require("../tools/capability-adapter-registry.js");
const { OutcomeVerifierRegistry } = require("../verification/verifier-registry.js");
const { CapabilityExecutionAuthority } = require("./capability-execution-authority.js");
const { AuthorityCoverage } = require("./authority-coverage.js");
const { createReminderScheduleExecutor, verifyReminderScheduleOutcome } = require("../reminders/executor.js");
const { createRemindersListExecutor, verifyRemindersListOutcome, createRemindersCancelExecutor, createRemindersCancelPreview, verifyRemindersCancelOutcome } = require("../reminders/manage-executor.js");
const { createCommunicationsSendExecutor, verifyCommunicationsSendOutcome } = require("../communications/executor.js");
const { createMediaPlayExecutor, verifyMediaPlayOutcome } = require("../media/executor.js");
const { createMediaControlExecutor, verifyMediaControlOutcome } = require("../media/control-executor.js");
const { createVideoSearchExecutor, verifyVideoSearchOutcome } = require("../media/video-search-executor.js");
const { createLogisticsTrackExecutor, verifyLogisticsTrackOutcome } = require("../logistics/executor.js");
const { createDocumentsCreateExecutor, verifyDocumentsCreateOutcome } = require("../documents/executor.js");
const { createResumeCreateExecutor, verifyResumeCreateOutcome } = require("../resume/executor.js");
const { createDocumentsReadExecutor, verifyDocumentsReadOutcome } = require("../documents/read-executor.js");
const { createListsCreateExecutor, verifyListsCreateOutcome, createListsReadExecutor, verifyListsReadOutcome,
  createListsUpdateExecutor, verifyListsUpdateOutcome } = require("../lists/executor.js");
const { createAutomationTriggerExecutor, verifyAutomationTriggerOutcome } = require("../automations/executor.js");
const { createMapsViewExecutor, verifyMapsViewOutcome } = require("../maps/executor.js");
const { createTelehealthPrepareExecutor, verifyTelehealthPrepareOutcome, createOperationPlanExecutor, verifyOperationPlanOutcome } = require("../data/prepared-record-executors.js");
const { createHealthRecordExecutor, verifyHealthRecordOutcome } = require("../health/executor.js");
const { createChronicDiseaseIntakeExecutor, verifyChronicDiseaseIntakeOutcome, createChronicDiseaseReadingExecutor,
  verifyChronicDiseaseReadingOutcome, createChronicDiseaseSummaryExecutor, verifyChronicDiseaseSummaryOutcome } = require("../health/chronic-executor.js");
const { createPharmacyFindExecutor, verifyPharmacyFindOutcome, createClinicFindExecutor, verifyClinicFindOutcome } = require("../health/places-executor.js");
const { createBusinessExecutor, createBusinessWorkspaceCounter, createBusinessClients, createBusinessReader, createBusinessPreview, verifyBusinessOutcome } = require("../business/authoritative-executor.js");
const { BusinessRepository } = require("../business/repository.js");
const { createBriefService } = require("../brief/service.js");
const { BriefSettingsRepository } = require("../brief/settings.js");
const { createWeatherAlertService } = require("../alerts/service.js");
const { createWeeklySummaryService, WeeklySummarySettingsRepository } = require("../brief/weekly.js");
const { createCompanion } = require("../companion/index.js");
const { CircleRepository } = require("../companion/circle-repository.js");
const { FarmRecordRepository } = require("../farmwork/store.js");
const { HealthRecordRepository } = require("../healthwork/store.js");
const { CheckinSettingsRepository, CheckinStateRepository } = require("../companion/checkin-store.js");
const { MedicationRepository } = require("../companion/medication-store.js");
const { MemoryBookRepository } = require("../companion/memory-book-store.js");
const { WellnessRepository } = require("../wellness/store.js");
const { RepeatReminderRepository } = require("../reminders/repeat-store.js");
const { createRepeatReminderService } = require("../reminders/repeat-service.js");
const { CommunityRepository } = require("../community/store.js");
const { createLiveFeeds } = require("../knowledge/live-feeds.js");
const { createKoachLearnCatalog } = require("../knowledge/koachlearn-courses.js");
const { createBuildBusiness } = require("../business/builder/journey.js");
const { createStorePages } = require("../business/builder/store-page.js");
const { createKoachLearnSync } = require("../knowledge/koachlearn-sync.js");
const { createCourseBilling } = require("../billing/course-billing.js");
const { createKoachLearnInsights } = require("../knowledge/koachlearn-insights.js");
const { WeatherAlertSettingsRepository } = require("../alerts/settings.js");

function createRuntime({ env = process.env, executors = {}, verifier, planningModel, logger = console, fetchFn, reminderSample = null } = {}) {
  const config = assertProductionConfig(readConfig(env));
  const adapter = createPostgresAdapter(config);
  if (!adapter) throw new Error("PostgreSQL is required for the authoritative Nexus runtime.");
  const db = createDatabaseRuntime({ adapter, logger });
  const conversations = new ConversationRepository(db);
  const tasks = new TaskRepository(db);
  const executions = new ExecutionRepository(db);
  const tools = new ToolRegistry(db);
  const consents = new ConsentRepository(db);
  const audit = new AuditRepository(db);
  const memory = new MemoryRepository(db);
  const jobs = new JobRepository(db);
  const access = new AccessControl(db);
  const artifacts = new ArtifactRepository(db);
  const sync = new SyncRepository(db);
  const observability = new ObservabilityRepository(db, { dailyCostLimitCents: env.NEXUS_DAILY_COST_LIMIT_CENTS || 0 });
  const models = new ModelGovernanceRepository(db);
  const outcomes = new OutcomeRepository(db);
  const records = new RecordRepository(db);
  // Paying for Koach Learn courses (nexus/billing): prices, what each person bought, Stripe and Paystack checkout. Courses are paid only when KOACHLEARN_COURSES_PAID=1.
  const courseBilling = createCourseBilling({ env, records });
  const businessRecords = new BusinessRepository(db);
  const documents = new DocumentRepository(db);
  const workspaceStates = new WorkspaceStateRepository(records);
  const autonomyControl = new AutonomyControlRepository(records);
  const workspaceMigrations = new WorkspaceMigrationRepository(db);
  const devices = new DeviceRepository(db);
  const deviceTokens = env.NEXUS_DEVICE_TOKEN_KEY ? new DeviceTokenVault(env.NEXUS_DEVICE_TOKEN_KEY) : null;
  const notifications = new NotificationRepository(db);
  const objectStorage = createObjectStore(env);
  // Found live (restriction-bypass follow-up audit): executeDeletion/purgeExpired only ever nulled an
  // artifact's object_key column -- nothing told the real S3 object to delete itself, so "erased" bytes
  // stayed live in the bucket forever. objectStorage is created above (moved up from further down this
  // function) specifically so it can be handed to DataLifecycleRepository here; it's null when S3 isn't
  // configured (createObjectStore's own contract), and both methods already handle that gracefully.
  const dataLifecycle = new DataLifecycleRepository(db, { objectStorage });
  const schedules = new ScheduleRepository(db);
  const applications = new ApplicationRegistry(defaultApplicationManifests());
  const providers = createProviderCatalog({ env, fetchFn });
  const acceptance = new ProductionAcceptanceRepository(db);
  const path2Evidence = new Path2EvidenceRepository(db);
  // Built here, before LOCAL_EXECUTORS, because the executors below are created at once (a const used before this line would stop the whole runtime from starting).
  const repeatReminderRecords = new RepeatReminderRepository(db);
  // A growing set of canonical tools gets a REAL local/direct executor
  // instead of the scripts/provider-engines.js mock every other tool here
  // still uses -- none of these can produce that mock's signed HMAC
  // provider receipt, so each also needs its own verifier rather than the
  // shared provider_receipt check below. reminders.schedule was the first
  // (writes a real row via NotificationRepository); this list is the
  // reusable pattern for adding more, not a ceiling.
  const LOCAL_EXECUTORS = {
    "reminders.schedule": { create: () => createReminderScheduleExecutor({ notifications }), verify: verifyReminderScheduleOutcome, method: "local_notification_enqueue" },
    "reminders.list": { create: () => createRemindersListExecutor({ notifications }), verify: verifyRemindersListOutcome, method: "real_reminder_lookup" },
    "reminders.cancel": { create: () => createRemindersCancelExecutor({ notifications }), verify: verifyRemindersCancelOutcome, method: "real_reminder_cancel" },
    "communications.send": { create: () => createCommunicationsSendExecutor({ env }), verify: verifyCommunicationsSendOutcome, method: "real_provider_send" },
    "documents.create": { create: () => createDocumentsCreateExecutor({ env, documents }), verify: verifyDocumentsCreateOutcome, method: "real_local_export" },
    "resume.create": { create: () => createResumeCreateExecutor({ env, documents, memory, translateDocument: createDocumentTranslator({ env }) }), verify: verifyResumeCreateOutcome, method: "real_resume_export" },
    "documents.read": { create: () => createDocumentsReadExecutor({ documents }), verify: verifyDocumentsReadOutcome, method: "real_document_lookup" },
    "lists.create": { create: () => createListsCreateExecutor({ records }), verify: verifyListsCreateOutcome, method: "real_record_write" },
    "lists.read": { create: () => createListsReadExecutor({ records }), verify: verifyListsReadOutcome, method: "real_record_lookup" },
    "lists.update": { create: () => createListsUpdateExecutor({ records }), verify: verifyListsUpdateOutcome, method: "real_record_write" },
    "maps.view": { create: () => createMapsViewExecutor({ env }), verify: verifyMapsViewOutcome, method: "real_route_computation" },
    "media.play": { create: () => createMediaPlayExecutor({ env }), verify: verifyMediaPlayOutcome, method: "real_music_provider_lookup" },
    "media.control": { create: () => createMediaControlExecutor(), verify: verifyMediaControlOutcome, method: "client_player_instruction" },
    "videos.search": { create: () => createVideoSearchExecutor({ env }), verify: verifyVideoSearchOutcome, method: "real_video_search" },
    "logistics.track": { create: () => createLogisticsTrackExecutor({ env }), verify: verifyLogisticsTrackOutcome, method: "real_route_computation" },
    "health.record": { create: () => createHealthRecordExecutor({ records }), verify: verifyHealthRecordOutcome, method: "real_record_write" },
    "telehealth.prepare": { create: () => createTelehealthPrepareExecutor({ records }), verify: verifyTelehealthPrepareOutcome, method: "real_record_write" },
    "drone.plan": { create: () => createOperationPlanExecutor({ records }), verify: verifyOperationPlanOutcome, method: "real_record_write" },
    "offline.sync": { create: () => createOfflineSyncStatusExecutor({ sync }), verify: verifyOfflineSyncStatusOutcome, method: "real_server_state" },
    "health.chronic-intake": { create: () => createChronicDiseaseIntakeExecutor({ records }), verify: verifyChronicDiseaseIntakeOutcome, method: "real_record_write" },
    "health.chronic-reading": { create: () => createChronicDiseaseReadingExecutor({ records }), verify: verifyChronicDiseaseReadingOutcome, method: "real_record_write" },
    "health.chronic-summary": { create: () => createChronicDiseaseSummaryExecutor({ records }), verify: verifyChronicDiseaseSummaryOutcome, method: "real_record_lookup" },
    "pharmacy.find": { create: () => createPharmacyFindExecutor({ env, memory }), verify: verifyPharmacyFindOutcome, method: "real_osm_place_search_with_local_fallback" },
    "clinic.find": { create: () => createClinicFindExecutor({ env, memory }), verify: verifyClinicFindOutcome, method: "real_osm_place_search_with_local_fallback" },
    // Confirmed live: a real user's typed "add a donor"/"log an expense"/etc.
    // never reached nexus/business/* at all (see canonical-provider-
    // definitions.js's note on business.manage/business.query) -- both tools
    // share this one executor since nexus/business/voice-dispatch.js's run()
    // already branches internally on whether the command is a read or a
    // write.
    "business.manage": { create: () => createBusinessExecutor({ repository: businessRecords, access, consents, env }), verify: verifyBusinessOutcome, method: "real_business_workspace_write" },
    "business.query": { create: () => createBusinessExecutor({ repository: businessRecords, access, consents, env }), verify: verifyBusinessOutcome, method: "real_business_workspace_write" },
    "automations.trigger": { create: () => createAutomationTriggerExecutor({ records }), verify: verifyAutomationTriggerOutcome, method: "real_outside_post" }
  };
  const localExecutorFns = Object.fromEntries(Object.entries(LOCAL_EXECUTORS).map(([toolId, entry]) => [toolId, entry.create()]));
  const governedExecutors = Object.assign({}, providers.executors, localExecutorFns, executors);
  const adapters = new CapabilityAdapterRegistry();
  const verifiers = new OutcomeVerifierRegistry();
  const verifyOutcome = verifier || (input => providers.verify(input));
  for (const [toolId, execute] of Object.entries(governedExecutors)) {
    const local = LOCAL_EXECUTORS[toolId] && !executors[toolId] ? LOCAL_EXECUTORS[toolId] : null;
    adapters.register({ toolId, implementation: `authoritative:${toolId}`, provider: providers.executors[toolId] ? "canonical-provider" : "runtime", execute });
    verifiers.register({ toolId, method: local ? local.method : "provider_receipt",
      verify: local ? local.verify : verifyOutcome });
  }
  const authority = new CapabilityExecutionAuthority({ adapters, verifiers,
    observe: event => observability.record({ tenantId: event.tenantId, actorId: event.actorId,
      traceId: event.traceId, correlationId: event.correlationId, taskId: event.taskId,
      component: "capability-execution-authority", eventType: event.eventType,
      outcome: event.eventType.endsWith(".failed") ? "failed" : "observed", metadata: event }) });
  const authorityCoverage = new AuthorityCoverage({ applications, tools, adapters, verifiers });
  const cutover = new WorkspaceCutoverPolicy({ migrations: workspaceMigrations, applications, authorityCoverage });
  const engine = new AuthoritativeTaskEngine({ conversations, tasks, tools, executions, consents,
    audit, observability, executors: governedExecutors, verifier: verifyOutcome, authority, jobs, autonomyControl });
  // Found live (record-repository/consent follow-up audit): this is one of
  // the two highest-frequency real, metered OpenAI call sites in the whole
  // app (invoked on nearly every conversational turn that doesn't match a
  // deterministic intent matcher), but it was never given the observability
  // instance the per-tool cost_limit_cents check in AuthoritativeTaskEngine
  // .execute() relies on -- so NEXUS_DAILY_COST_LIMIT_CENTS never applied to
  // it at all, unlike every tool executed through the engine.
  const model = planningModel || (config.ai.openaiApiKey ? new OpenAiPlanningModel({ apiKey: config.ai.openaiApiKey, model: config.ai.model, observability }) : null);
  const farmRecords = new FarmRecordRepository(db);
  const healthRecords = new HealthRecordRepository(db);
  // Exposed on the runtime alongside farmRecords/healthRecords, not just handed
  // to the planner, so situational-awareness.wellness-sweep (nexus/workers/
  // handlers.js) can run the exact same real listStaleWorkoutGoalPrincipals()
  // query a background job needs -- one instance, reused, not a second copy.
  const wellnessRecords = new WellnessRepository(db);
  const brief = createBriefService({ notifications, settings: new BriefSettingsRepository(db), memory, farmRecords, healthRecords, devices, autonomyControl });
  const repeatReminders = createRepeatReminderService({ notifications, store: repeatReminderRecords, devices });
  const alerts = createWeatherAlertService({ notifications, settings: new WeatherAlertSettingsRepository(db), memory, devices, autonomyControl });
  const weekly = createWeeklySummaryService({ notifications, settings: new WeeklySummarySettingsRepository(db), memory, devices, autonomyControl });
  const circleRepository = new CircleRepository(db);
  const companion = createCompanion({ circle: circleRepository, checkinSettings: new CheckinSettingsRepository(db), checkinState: new CheckinStateRepository(db), medicationStore: new MedicationRepository(db), memoryBookStore: new MemoryBookRepository(db), memory, notifications, devices, autonomyControl });
  const planner = model ? new OpenEndedPlanner({ model, tools, applications, memory, brief, alerts, weekly, companion, automationRecords: records, wellnessStore: wellnessRecords, repeatReminders: repeatReminderRecords,
    community: { store: new CommunityRepository(db), notifications, nameOf: args => circleRepository.userName(args) },
    farmWork: { store: farmRecords, notifications, nameOf: args => circleRepository.userName(args) },
    healthWork: { store: healthRecords, notifications, nameOf: args => circleRepository.userName(args) },
    healthReadings: { records },
    // Open federal grants and the newest Federal Register notices, live from two free government feeds (no key, no cost per lookup): see knowledge/live-feeds.js.
    liveFeeds: createLiveFeeds(),
    // Koach Learn's courses in the person's language, from the catalogue learners browse (read once an hour, no key, no cost): see knowledge/koachlearn-courses.js.
    koachLearn: createKoachLearnCatalog(),
    // The learner's Koach Learn certificates, read from Koach Learn's admin pages by an admin account made for Kyro (the owner sets KOACHLEARN_SYNC_EMAIL and KOACHLEARN_SYNC_PASSWORD in Render; off without them): see knowledge/koachlearn-sync.js.
    koachLearnSync: createKoachLearnSync({ email: env.KOACHLEARN_SYNC_EMAIL || "", password: env.KOACHLEARN_SYNC_PASSWORD || "" }),
    courseBilling,
    // Build My Business: from an idea to a launched business in one saved conversation (business/builder/journey.js); its order page is written to the person's own business workspace.
    buildBusiness: createBuildBusiness({ records, model, pages: createStorePages({ repository: businessRecords, access, consents, env }) }),
    // Learners' "this wording is confusing" reports and quick-check pass rates by language, for the owner (knowledge/koachlearn-insights.js).
    koachLearnInsights: createKoachLearnInsights({ records, env }),
    // "Call my phone with a sample reminder": the owner's practice reminder call, placed by server.js (business/reminder-calls.js).
    reminderSample,
    // The person's saved documents, so "Export it as a PDF" can find the latest one (see planner.js exportLatestDocumentPlan).
    documents,
    // How many business/nonprofit workspaces the person has, read the way the business tools read them (same access check); lets the planner say "no workspace yet" before it asks for a yes.
    businessWorkspaces: { count: createBusinessWorkspaceCounter({ repository: businessRecords, access, consents, env }), clients: createBusinessClients({ repository: businessRecords, access, consents, env }), read: createBusinessReader({ repository: businessRecords, access, consents, env }) } }) : null;
  const agent = planner ? new AgentService({ planner, engine, tasks, conversations, audit, cutover, translateDocument: createDocumentTranslator({ env }) }) : null;
  const behavior = agent ? new BehaviorSpine({ agent, engine, tasks, conversations, workspaceStates, businessPreview: createBusinessPreview({ repository: businessRecords, access, consents, env }), reminderCancelPreview: createRemindersCancelPreview({ notifications }), translatePrompt: createPromptTranslator({ env, fetchFn: fetchFn || globalThis.fetch }), translateReply: createReplyTranslator({ env, fetchFn: fetchFn || globalThis.fetch }) }) : null;
  const ready = providers.register(tools);
  return Object.freeze({ config, adapter, db, brief, repeatReminders, repeatReminderRecords, alerts, weekly, companion, conversations, tasks, executions, tools, consents,
    audit, memory, jobs, access, artifacts, sync, observability, models, outcomes, records, courseBilling, farmRecords, healthRecords, wellnessRecords, businessRecords, documents, workspaceStates, workspaceMigrations, autonomyControl, cutover, devices, deviceTokens, notifications, dataLifecycle, schedules, applications,
    engine, planner, agent, behavior, providers, adapters, verifiers, authority, authorityCoverage, acceptance, path2Evidence, objectStorage, ready,
    async close() { await adapter.close(); } });
}

module.exports = Object.freeze({ createRuntime });
