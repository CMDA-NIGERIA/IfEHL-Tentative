import * as React from 'react';
import { EMAIL_FOOTER_IMAGE, EMAIL_HEADER_IMAGE, emailImageStyle } from './branding';

interface ApprovalEmailProps {
  firstName: string;
  registrationId: string;
  campaignTitle?: string;
  campaignDates?: string;
  campaignVenue?: string;
  contactPhone?: string;
  contactEmail?: string;
  whatsappGroupLink?: string;
  customMessage?: string;
  footerText?: string;
}

export const ApprovalEmail: React.FC<ApprovalEmailProps> = ({
  firstName,
  registrationId,
  campaignTitle = 'IFEHL',
  campaignDates = '16-23rd November, 2026',
  campaignVenue = 'Wholeness House, Gwagalada, Abuja',
  contactPhone = '08091533339',
  contactEmail = 'ifehl@cmdanigeria.org',
  whatsappGroupLink,
  customMessage,
  footerText,
}) => (
  <div style={{
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    color: '#333',
    maxWidth: '600px',
    margin: '0 auto',
    padding: '20px',
  }}>
    <img
      src={EMAIL_HEADER_IMAGE}
      alt="IfEHL"
      width={600}
      style={{ ...emailImageStyle, marginBottom: '16px' }}
    />
    <div style={{
      backgroundColor: '#6633cc',
      padding: '30px 20px',
      borderRadius: '8px 8px 0 0',
      textAlign: 'center' as const,
    }}>
      <h1 style={{
        color: 'white',
        margin: '0',
        fontSize: '24px',
        fontWeight: 'bold',
      }}>
        Registration Approved
      </h1>
      <p style={{ color: 'white', opacity: 0.9, margin: '10px 0 0 0', fontSize: '16px' }}>
        {campaignTitle}
      </p>
    </div>
    
    <div style={{
      backgroundColor: '#ffffff',
      padding: '30px',
      borderRadius: '0 0 8px 8px',
      border: '1px solid #e1e1e1',
      borderTop: 'none',
    }}>
      <p style={{ fontSize: '16px', lineHeight: '1.5', marginBottom: '20px' }}>
        Dear <span style={{ fontWeight: 'bold' }}>{firstName}</span>,
      </p>
      
      <div style={{
        backgroundColor: '#ecfdf5',
        border: '1px solid #10b981',
        borderRadius: '8px',
        padding: '20px',
        marginBottom: '25px',
        textAlign: 'center' as const,
      }}>
        <h2 style={{ color: '#065f46', margin: '0 0 8px 0', fontSize: '20px' }}>
          Your registration has been approved!
        </h2>
        <p style={{ color: '#047857', margin: '0', fontSize: '14px' }}>
          Registration ID: <strong>{registrationId}</strong>
        </p>
      </div>

      <p style={{ fontSize: '16px', lineHeight: '1.6', marginBottom: '20px', whiteSpace: 'pre-line' }}>
        {customMessage || `We are pleased to inform you that your registration for ${campaignTitle} has been approved. You are now officially a participant!`}
      </p>

      <div style={{
        backgroundColor: '#f9f9f9',
        padding: '20px',
        borderRadius: '8px',
        marginBottom: '25px',
      }}>
        <h2 style={{ fontSize: '18px', fontWeight: 'bold', marginTop: '0', color: '#6633cc' }}>
          Event Details
        </h2>
        <div style={{ marginBottom: '8px' }}>
          <strong>Date:</strong> {campaignDates}
        </div>
        <div style={{ marginBottom: '8px' }}>
          <strong>Venue:</strong> {campaignVenue}
        </div>
      </div>

      <p style={{ fontSize: '16px', lineHeight: '1.6', marginBottom: '20px' }}>
        We look forward to seeing you at the event. If you have any questions, please don't hesitate to contact us at <strong>{contactPhone}</strong> or email <strong>{contactEmail}</strong>.
      </p>

      {whatsappGroupLink && (
        <div style={{ textAlign: 'center', marginBottom: '25px' }}>
          <a
            href={whatsappGroupLink}
            style={{
              display: 'inline-block',
              backgroundColor: '#25D366',
              color: 'white',
              padding: '12px 24px',
              textDecoration: 'none',
              borderRadius: '8px',
              fontWeight: 'bold',
              fontSize: '15px',
            }}
          >
            Join WhatsApp Group
          </a>
        </div>
      )}
      
      <p style={{ fontSize: '16px', lineHeight: '1.5', marginBottom: '0' }}>
        Best regards,<br />
        <span style={{ fontWeight: 'bold' }}>IfEHL Team</span>
        {footerText && (
          <>
            <br />
            {footerText}
          </>
        )}
      </p>
    </div>
    
    <div style={{ textAlign: 'center' as const, margin: '20px 0', color: '#666', fontSize: '12px' }}>
      © {new Date().getFullYear()} IfEHL. All rights reserved.
    </div>
    <img
      src={EMAIL_FOOTER_IMAGE}
      alt="IfEHL"
      width={600}
      style={{ ...emailImageStyle, marginTop: '16px' }}
    />
  </div>
);
