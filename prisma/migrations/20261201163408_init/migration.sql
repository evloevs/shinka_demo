-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'START',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Point" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orgId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKk" TEXT,
    "address" TEXT NOT NULL,
    "addressKk" TEXT,
    "city" TEXT NOT NULL,
    "lat" REAL,
    "lng" REAL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Almaty',
    "phone" TEXT,
    "whatsapp" TEXT,
    "telegram" TEXT,
    "twoGisUrl" TEXT,
    "logoUrl" TEXT,
    "brandColor" TEXT NOT NULL DEFAULT '#F5B700',
    "accentColor" TEXT NOT NULL DEFAULT '#111111',
    "workingHours" JSONB NOT NULL,
    "slotStepMinutes" INTEGER NOT NULL DEFAULT 30,
    "minLeadMinutes" INTEGER NOT NULL DEFAULT 30,
    "bookingDaysAhead" INTEGER NOT NULL DEFAULT 14,
    "callAheadMinutes" INTEGER NOT NULL DEFAULT 10,
    "noShowMinutes" INTEGER NOT NULL DEFAULT 10,
    "lateMinutes" INTEGER NOT NULL DEFAULT 20,
    "deviceTicketLimit" INTEGER NOT NULL DEFAULT 2,
    "numberResetTime" TEXT NOT NULL DEFAULT '00:00',
    "skipAheadMax" INTEGER NOT NULL DEFAULT 2,
    "geoCheck" BOOLEAN NOT NULL DEFAULT false,
    "geoRadiusM" INTEGER NOT NULL DEFAULT 500,
    "mode" TEXT NOT NULL DEFAULT 'OPEN',
    "closedMessage" TEXT,
    "defaultLocale" TEXT NOT NULL DEFAULT 'ru',
    "queueVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Point_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Post" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pointId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "pauseReason" TEXT,
    "pausedUntil" DATETIME,
    "acceptsOnline" BOOLEAN NOT NULL DEFAULT true,
    "pinHash" TEXT,
    CONSTRAINT "Post_pointId_fkey" FOREIGN KEY ("pointId") REFERENCES "Point" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Service" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pointId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "nameKk" TEXT NOT NULL,
    "descRu" TEXT,
    "descKk" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'SET',
    "defaultQty" INTEGER NOT NULL DEFAULT 1,
    "baseMinutes" INTEGER NOT NULL,
    "isBookable" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "Service_pointId_fkey" FOREIGN KEY ("pointId") REFERENCES "Point" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PriceRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "serviceId" TEXT NOT NULL,
    "vehicleType" TEXT,
    "radiusFrom" INTEGER,
    "radiusTo" INTEGER,
    "price" INTEGER NOT NULL,
    "minutes" INTEGER,
    "priority" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "PriceRule_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Client" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orgId" TEXT NOT NULL,
    "phone" TEXT,
    "name" TEXT,
    "locale" TEXT NOT NULL DEFAULT 'ru',
    "telegramChatId" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Client_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orgId" TEXT NOT NULL,
    "clientId" TEXT,
    "plate" TEXT NOT NULL,
    "plateDisplay" TEXT NOT NULL,
    "plateKind" TEXT NOT NULL DEFAULT 'KZ',
    "make" TEXT,
    "vehicleType" TEXT NOT NULL DEFAULT 'CAR',
    "radius" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Vehicle_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Vehicle_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Ticket" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pointId" TEXT NOT NULL,
    "serviceDay" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "token" TEXT NOT NULL,
    "deviceId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'ONLINE',
    "status" TEXT NOT NULL DEFAULT 'BOOKED',
    "scheduledAt" DATETIME NOT NULL,
    "sortAt" DATETIME NOT NULL,
    "plannedMinutes" INTEGER NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "clientId" TEXT,
    "plate" TEXT NOT NULL,
    "plateDisplay" TEXT NOT NULL,
    "make" TEXT,
    "vehicleType" TEXT NOT NULL,
    "radius" INTEGER,
    "phone" TEXT,
    "note" TEXT,
    "postId" TEXT,
    "away" BOOLEAN NOT NULL DEFAULT false,
    "notifyAhead" INTEGER,
    "skipCount" INTEGER NOT NULL DEFAULT 0,
    "callCount" INTEGER NOT NULL DEFAULT 0,
    "estimatedTotal" INTEGER NOT NULL,
    "totalAmount" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "arrivedAt" DATETIME,
    "calledAt" DATETIME,
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    "closedAt" DATETIME,
    "rating" INTEGER,
    "feedback" TEXT,
    CONSTRAINT "Ticket_pointId_fkey" FOREIGN KEY ("pointId") REFERENCES "Point" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Ticket_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Ticket_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Ticket_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TicketItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ticketId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'PLANNED',
    "qty" INTEGER NOT NULL DEFAULT 1,
    "unitPrice" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "minutes" INTEGER NOT NULL,
    CONSTRAINT "TicketItem_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TicketItem_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DayCounter" (
    "pointId" TEXT NOT NULL,
    "serviceDay" TEXT NOT NULL,
    "last" INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY ("pointId", "serviceDay"),
    CONSTRAINT "DayCounter_pointId_fkey" FOREIGN KEY ("pointId") REFERENCES "Point" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Staff" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orgId" TEXT NOT NULL,
    "pointId" TEXT,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "role" TEXT NOT NULL,
    "passwordHash" TEXT,
    "pinHash" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Staff_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Staff_pointId_fkey" FOREIGN KEY ("pointId") REFERENCES "Point" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Shift" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "staffId" TEXT NOT NULL,
    "postId" TEXT,
    "startAt" DATETIME NOT NULL,
    "endAt" DATETIME,
    CONSTRAINT "Shift_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Shift_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TireStorage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pointId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "slot" TEXT NOT NULL,
    "season" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 4,
    "radius" INTEGER,
    "brand" TEXT,
    "withRims" BOOLEAN NOT NULL DEFAULT false,
    "price" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'STORED',
    "receivedAt" DATETIME NOT NULL,
    "dueAt" DATETIME NOT NULL,
    "releasedAt" DATETIME,
    CONSTRAINT "TireStorage_pointId_fkey" FOREIGN KEY ("pointId") REFERENCES "Point" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TireStorage_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TireStorage_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ticketId" TEXT,
    "endpoint" TEXT NOT NULL,
    "keys" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PushSubscription_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pointId" TEXT NOT NULL,
    "ticketId" TEXT,
    "postId" TEXT,
    "staffId" TEXT,
    "actor" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Event_pointId_fkey" FOREIGN KEY ("pointId") REFERENCES "Point" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Event_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Event_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Point_slug_key" ON "Point"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Post_pointId_number_key" ON "Post"("pointId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Service_pointId_code_key" ON "Service"("pointId", "code");

-- CreateIndex
CREATE INDEX "PriceRule_serviceId_idx" ON "PriceRule"("serviceId");

-- CreateIndex
CREATE UNIQUE INDEX "Client_orgId_phone_key" ON "Client"("orgId", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_orgId_plate_key" ON "Vehicle"("orgId", "plate");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_token_key" ON "Ticket"("token");

-- CreateIndex
CREATE INDEX "Ticket_pointId_serviceDay_status_idx" ON "Ticket"("pointId", "serviceDay", "status");

-- CreateIndex
CREATE INDEX "Ticket_pointId_plate_status_idx" ON "Ticket"("pointId", "plate", "status");

-- CreateIndex
CREATE INDEX "Ticket_deviceId_idx" ON "Ticket"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_pointId_serviceDay_number_key" ON "Ticket"("pointId", "serviceDay", "number");

-- CreateIndex
CREATE INDEX "TicketItem_ticketId_idx" ON "TicketItem"("ticketId");

-- CreateIndex
CREATE UNIQUE INDEX "Staff_orgId_phone_key" ON "Staff"("orgId", "phone");

-- CreateIndex
CREATE INDEX "TireStorage_pointId_status_idx" ON "TireStorage"("pointId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "Event_pointId_createdAt_idx" ON "Event"("pointId", "createdAt");

-- CreateIndex
CREATE INDEX "Event_ticketId_idx" ON "Event"("ticketId");
