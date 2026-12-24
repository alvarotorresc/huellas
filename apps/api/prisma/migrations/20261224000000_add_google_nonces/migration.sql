-- Numbers the app has Google put in its token, each good for one sign-in.

CREATE TABLE "google_nonces" (
    "nonce_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "google_nonces_pkey" PRIMARY KEY ("nonce_hash")
);

CREATE INDEX "google_nonces_expires_at_idx" ON "google_nonces"("expires_at");
