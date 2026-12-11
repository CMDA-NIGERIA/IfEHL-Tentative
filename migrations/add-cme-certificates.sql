-- CME certificate system
-- Separate from the regular certificate tables: CME certificates show a name
-- only (no unique certificate number).

CREATE TABLE IF NOT EXISTS cme_certificate_templates (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    blob_url TEXT NOT NULL,
    file_name VARCHAR(255),
    uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cme_certificate_recipients (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    template_id INTEGER REFERENCES cme_certificate_templates(id) ON DELETE SET NULL,
    certificate_sent BOOLEAN DEFAULT FALSE,
    sent_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_cme_cert_recipients_sent ON cme_certificate_recipients(certificate_sent);
CREATE INDEX IF NOT EXISTS idx_cme_cert_recipients_email ON cme_certificate_recipients(email);

CREATE TABLE IF NOT EXISTS cme_certificate_settings (
    id SERIAL PRIMARY KEY,
    email_subject VARCHAR(255) DEFAULT 'Your IfEHL CME Certificate',
    email_message TEXT DEFAULT 'Dear {{name}},

Congratulations on successfully completing the IfEHL CME programme!

Please find your CME certificate attached to this email.

We commend your commitment to continuing professional development in healthcare.

Best regards,
IfEHL Team',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO cme_certificate_settings (id, email_subject, email_message)
VALUES (1, 'Your IfEHL CME Certificate', 'Dear {{name}},

Congratulations on successfully completing the IfEHL CME programme!

Please find your CME certificate attached to this email.

We commend your commitment to continuing professional development in healthcare.

Best regards,
IfEHL Team')
ON CONFLICT (id) DO NOTHING;
