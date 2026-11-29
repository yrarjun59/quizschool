-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "platformRole" TEXT NOT NULL DEFAULT 'SCHOOL',
    "canProvision" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "isRehearsal" BOOLEAN NOT NULL DEFAULT false,
    "loginToken" TEXT,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "AuthSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "revokedAt" DATETIME,
    "ipHint" TEXT,
    "userAgent" TEXT,
    CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Competition" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameNp" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'OFFICIAL',
    "lifecycle" TEXT NOT NULL DEFAULT 'draft',
    "version" INTEGER NOT NULL DEFAULT 1,
    "approvals" TEXT NOT NULL DEFAULT '{}',
    "screenLockEnabled" BOOLEAN NOT NULL DEFAULT false,
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "NewsItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'general',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'published',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "editedAt" DATETIME,
    "createdById" TEXT,
    CONSTRAINT "NewsItem_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NewsItem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Membership" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "schoolId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Membership_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Membership_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "School" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameNp" TEXT,
    "location" TEXT,
    "eligible" BOOLEAN NOT NULL DEFAULT true,
    "registeredAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "School_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SchoolLobbyState" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "schoolId" TEXT NOT NULL,
    "ready" BOOLEAN NOT NULL DEFAULT false,
    "readyAt" DATETIME,
    "lastSeenAt" DATETIME,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SchoolLobbyState_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DeviceLease" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sessionTokenHash" TEXT,
    "deviceLabel" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "grantedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" DATETIME,
    CONSTRAINT "DeviceLease_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeviceLease_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeviceLease_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ModuleRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'pending',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "config" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ModuleRun_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Question" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "roundId" TEXT,
    "type" TEXT NOT NULL,
    "logicalId" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "prompt" TEXT NOT NULL,
    "promptNp" TEXT,
    "answer" TEXT NOT NULL,
    "answerNp" TEXT,
    "category" TEXT,
    "categoryId" TEXT,
    "explanation" TEXT,
    "points" INTEGER NOT NULL DEFAULT 10,
    "mediaKind" TEXT NOT NULL DEFAULT 'none',
    "mediaUrl" TEXT,
    "mediaCaption" TEXT,
    "options" TEXT,
    "correctIndex" INTEGER,
    "format" TEXT NOT NULL DEFAULT 'text',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "meta" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Question_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Question_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "ModuleRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Question_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "RoundConfig" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Question_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT,
    "actorUserId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT,
    "detail" TEXT NOT NULL DEFAULT '{}',
    "ok" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Ruleset" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "normalStatus" TEXT NOT NULL DEFAULT 'draft',
    "quickStatus" TEXT NOT NULL DEFAULT 'draft',
    "values" TEXT NOT NULL DEFAULT '{}',
    "sourceNotes" TEXT NOT NULL DEFAULT '[]',
    "packId" TEXT,
    "approvedById" TEXT,
    "approvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Ruleset_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "logicalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameNp" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Category_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "uploaderId" TEXT,
    "kind" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "durationSec" REAL,
    "sha256" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MediaAsset_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MediaAsset_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "QuestionMedia" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "questionId" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "ord" INTEGER NOT NULL DEFAULT 0,
    "caption" TEXT,
    CONSTRAINT "QuestionMedia_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QuestionMedia_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaAsset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RoundConfig" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "logicalId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "titleNp" TEXT,
    "type" TEXT NOT NULL DEFAULT 'direct',
    "ord" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "selectionMode" TEXT NOT NULL DEFAULT 'team_selected',
    "turnOrder" TEXT NOT NULL DEFAULT 'rotation',
    "config" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RoundConfig_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RoundConfig_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "ModuleRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RoundCategory" (
    "roundId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,

    PRIMARY KEY ("roundId", "categoryId"),
    CONSTRAINT "RoundCategory_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "RoundConfig" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RoundCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "NormalTurn" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "roundId" TEXT,
    "state" TEXT NOT NULL DEFAULT 'TURN_PREP',
    "ownerSchoolId" TEXT,
    "activeSchoolId" TEXT,
    "questionId" TEXT,
    "tileNumber" INTEGER,
    "selectionDeadline" DATETIME,
    "answerDeadline" DATETIME,
    "pausedRemainingMs" INTEGER,
    "pausedAt" DATETIME,
    "mediaReady" BOOLEAN NOT NULL DEFAULT false,
    "answerTriggeredAt" DATETIME,
    "passOrdinal" INTEGER NOT NULL DEFAULT 0,
    "turnIndex" INTEGER NOT NULL DEFAULT 0,
    "startedAt" DATETIME,
    "closedAt" DATETIME,
    "revealedAt" DATETIME,
    "voidReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "NormalTurn_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NormalTurn_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "ModuleRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NormalTurn_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "RoundConfig" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "NormalTurn_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "NormalAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "turnId" TEXT NOT NULL,
    "questionId" TEXT,
    "ordinal" INTEGER NOT NULL DEFAULT 0,
    "schoolId" TEXT NOT NULL,
    "outcome" TEXT NOT NULL DEFAULT 'answering',
    "pointsDelta" INTEGER NOT NULL DEFAULT 0,
    "secondsGiven" INTEGER NOT NULL DEFAULT 0,
    "deadline" DATETIME,
    "hostNote" TEXT,
    "judgeRecommendation" TEXT,
    "decidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NormalAttempt_turnId_fkey" FOREIGN KEY ("turnId") REFERENCES "NormalTurn" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NormalAttempt_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NormalAttempt_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ScoreFact" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "attemptId" TEXT,
    "kind" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "reason" TEXT,
    "reversedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScoreFact_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ScoreFact_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ScoreFact_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "NormalAttempt" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CommandReceipt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "command" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "result" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CommandReceipt_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CommandReceipt_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DeviceAck" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "ackedRevision" INTEGER NOT NULL DEFAULT 0,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DeviceAck_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeviceAck_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AccessCode" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'SCHOOL',
    "schoolId" TEXT,
    "codeHmac" TEXT NOT NULL,
    "codePlain" TEXT,
    "status" TEXT NOT NULL DEFAULT 'issued',
    "issuedById" TEXT,
    "redeemedAt" DATETIME,
    "redeemedByLeaseId" TEXT,
    "expiresAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AccessCode_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AccessCode_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AccessCode_redeemedByLeaseId_fkey" FOREIGN KEY ("redeemedByLeaseId") REFERENCES "DeviceLease" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AccessCode_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DeviceRegistry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "schoolId" TEXT,
    "displayName" TEXT NOT NULL,
    "lastIp" TEXT,
    "userAgent" TEXT,
    "codeMask" TEXT,
    "approval" TEXT NOT NULL DEFAULT 'waiting',
    "joinedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accessExpiresAt" DATETIME,
    "focusLostCount" INTEGER NOT NULL DEFAULT 0,
    "focusLastEvent" TEXT,
    "focusLastSeen" DATETIME,
    "leaseId" TEXT,
    CONSTRAINT "DeviceRegistry_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeviceRegistry_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeviceRegistry_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "DeviceLease" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "QuickRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'pending',
    "questionSet" TEXT NOT NULL DEFAULT '[]',
    "questionCount" INTEGER NOT NULL DEFAULT 0,
    "ruleVersion" TEXT NOT NULL DEFAULT '{}',
    "cutoffPolicy" TEXT NOT NULL DEFAULT '{}',
    "durationSec" INTEGER NOT NULL DEFAULT 120,
    "startedAt" DATETIME,
    "deadline" DATETIME,
    "finishedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "QuickRun_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QuickRun_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "ModuleRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "QuickAssignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "permutation" TEXT NOT NULL,
    "currentIndex" INTEGER NOT NULL DEFAULT 0,
    "optionOrders" TEXT NOT NULL DEFAULT '{}',
    "state" TEXT NOT NULL DEFAULT 'waiting',
    "assignmentVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "QuickAssignment_runId_fkey" FOREIGN KEY ("runId") REFERENCES "QuickRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QuickAssignment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "QuickResponse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "optionId" TEXT,
    "kind" TEXT NOT NULL,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "onTime" BOOLEAN NOT NULL DEFAULT true,
    "requestId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "QuickResponse_runId_fkey" FOREIGN KEY ("runId") REFERENCES "QuickRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QuickResponse_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QuickResponse_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ResultRelease" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "competitionId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "releasedById" TEXT,
    "note" TEXT,
    "snapshot" TEXT NOT NULL,
    "releasedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ResultRelease_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ResultRelease_releasedById_fkey" FOREIGN KEY ("releasedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SiteSetting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL DEFAULT '{}',
    "updatedBy" TEXT,
    "updatedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "User_loginToken_key" ON "User"("loginToken");

-- CreateIndex
CREATE UNIQUE INDEX "AuthSession_tokenHash_key" ON "AuthSession"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "Competition_code_key" ON "Competition"("code");

-- CreateIndex
CREATE INDEX "NewsItem_competitionId_status_publishedAt_idx" ON "NewsItem"("competitionId", "status", "publishedAt");

-- CreateIndex
CREATE INDEX "Membership_competitionId_role_idx" ON "Membership"("competitionId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_userId_competitionId_role_key" ON "Membership"("userId", "competitionId", "role");

-- CreateIndex
CREATE INDEX "School_competitionId_idx" ON "School"("competitionId");

-- CreateIndex
CREATE UNIQUE INDEX "School_competitionId_code_key" ON "School"("competitionId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolLobbyState_schoolId_key" ON "SchoolLobbyState"("schoolId");

-- CreateIndex
CREATE INDEX "DeviceLease_competitionId_schoolId_status_idx" ON "DeviceLease"("competitionId", "schoolId", "status");

-- CreateIndex
CREATE INDEX "ModuleRun_competitionId_order_idx" ON "ModuleRun"("competitionId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "ModuleRun_competitionId_type_key" ON "ModuleRun"("competitionId", "type");

-- CreateIndex
CREATE INDEX "Question_moduleId_order_idx" ON "Question"("moduleId", "order");

-- CreateIndex
CREATE INDEX "Question_roundId_idx" ON "Question"("roundId");

-- CreateIndex
CREATE INDEX "AuditLog_competitionId_createdAt_idx" ON "AuditLog"("competitionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Ruleset_competitionId_key" ON "Ruleset"("competitionId");

-- CreateIndex
CREATE UNIQUE INDEX "Category_competitionId_logicalId_key" ON "Category"("competitionId", "logicalId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_storageKey_key" ON "MediaAsset"("storageKey");

-- CreateIndex
CREATE INDEX "MediaAsset_competitionId_kind_idx" ON "MediaAsset"("competitionId", "kind");

-- CreateIndex
CREATE INDEX "QuestionMedia_questionId_ord_idx" ON "QuestionMedia"("questionId", "ord");

-- CreateIndex
CREATE INDEX "RoundConfig_moduleId_ord_idx" ON "RoundConfig"("moduleId", "ord");

-- CreateIndex
CREATE UNIQUE INDEX "RoundConfig_moduleId_logicalId_key" ON "RoundConfig"("moduleId", "logicalId");

-- CreateIndex
CREATE INDEX "NormalTurn_moduleId_turnIndex_idx" ON "NormalTurn"("moduleId", "turnIndex");

-- CreateIndex
CREATE INDEX "NormalAttempt_schoolId_idx" ON "NormalAttempt"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "NormalAttempt_turnId_ordinal_key" ON "NormalAttempt"("turnId", "ordinal");

-- CreateIndex
CREATE INDEX "ScoreFact_competitionId_schoolId_idx" ON "ScoreFact"("competitionId", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "CommandReceipt_competitionId_requestId_key" ON "CommandReceipt"("competitionId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceAck_competitionId_schoolId_key" ON "DeviceAck"("competitionId", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "AccessCode_redeemedByLeaseId_key" ON "AccessCode"("redeemedByLeaseId");

-- CreateIndex
CREATE INDEX "AccessCode_competitionId_status_idx" ON "AccessCode"("competitionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AccessCode_competitionId_codeHmac_key" ON "AccessCode"("competitionId", "codeHmac");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceRegistry_leaseId_key" ON "DeviceRegistry"("leaseId");

-- CreateIndex
CREATE INDEX "DeviceRegistry_competitionId_approval_idx" ON "DeviceRegistry"("competitionId", "approval");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceRegistry_competitionId_role_schoolId_key" ON "DeviceRegistry"("competitionId", "role", "schoolId");

-- CreateIndex
CREATE INDEX "QuickRun_competitionId_state_idx" ON "QuickRun"("competitionId", "state");

-- CreateIndex
CREATE INDEX "QuickAssignment_schoolId_idx" ON "QuickAssignment"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "QuickAssignment_runId_schoolId_key" ON "QuickAssignment"("runId", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "QuickResponse_runId_schoolId_questionId_key" ON "QuickResponse"("runId", "schoolId", "questionId");

-- CreateIndex
CREATE UNIQUE INDEX "QuickResponse_runId_requestId_key" ON "QuickResponse"("runId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "ResultRelease_competitionId_revision_key" ON "ResultRelease"("competitionId", "revision");

