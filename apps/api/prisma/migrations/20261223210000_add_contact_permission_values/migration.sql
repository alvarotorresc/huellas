-- A migration of its own: a new value of an enum cannot be used by the transaction
-- that adds it.
CREATE TYPE "ContactRequestStatus" AS ENUM ('PENDING', 'GRANTED', 'DECLINED', 'REVIEW');

ALTER TYPE "ComplaintReason" ADD VALUE 'CONTACT_LIMIT_EXCEEDED';
ALTER TYPE "NotificationKey" ADD VALUE 'CONTACT_PERMISSION_REQUESTED';
ALTER TYPE "NotificationKey" ADD VALUE 'CONTACT_PERMISSION_GRANTED';
