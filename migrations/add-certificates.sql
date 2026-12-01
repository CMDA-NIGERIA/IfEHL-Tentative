-- Certificate system tables
CREATE TABLE IF NOT EXISTS certificate_templates (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    blob_url TEXT NOT NULL,
    file_name VARCHAR(255),
    uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS certificate_recipients (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    certificate_number VARCHAR(100),
    template_id INTEGER REFERENCES certificate_templates(id) ON DELETE SET NULL,
    certificate_sent BOOLEAN DEFAULT FALSE,
    sent_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE certificate_recipients ADD COLUMN IF NOT EXISTS certificate_number VARCHAR(100);

CREATE INDEX IF NOT EXISTS idx_cert_recipients_sent ON certificate_recipients(certificate_sent);
CREATE INDEX IF NOT EXISTS idx_cert_recipients_email ON certificate_recipients(email);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cert_recipients_certificate_number
    ON certificate_recipients(certificate_number)
    WHERE certificate_number IS NOT NULL;

CREATE TABLE IF NOT EXISTS certificate_settings (
    id SERIAL PRIMARY KEY,
    email_subject VARCHAR(255) DEFAULT 'Your IfEHL Certificate of Participation',
    email_message TEXT DEFAULT 'Dear {{name}},

Congratulations on successfully completing the IfEHL Basic Course!

Please find your personalised Certificate of Participation attached to this email.

We commend your commitment to excellence in healthcare leadership and look forward to seeing the impact you will make.

Best regards,
IfEHL Team',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Insert default settings
INSERT INTO certificate_settings (id, email_subject, email_message)
VALUES (1, 'Your IfEHL Certificate of Participation', 'Dear {{name}},

Congratulations on successfully completing the IfEHL Basic Course!

Please find your personalised Certificate of Participation attached to this email.

We commend your commitment to excellence in healthcare leadership and look forward to seeing the impact you will make.

Best regards,
IfEHL Team')
ON CONFLICT (id) DO NOTHING;
