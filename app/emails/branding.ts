// Shared image branding for outgoing emails.
import type { CSSProperties } from 'react';
//
// Email clients cannot resolve relative paths, so every image needs an absolute
// URL. The custom domain is the public-facing host used by the rest of the app.
const baseUrl = (process.env.EMAIL_BASE_URL || 'https://ifehl.cmdanigeria.org').replace(/\/+$/, '');

// These files are PNGs stored in public/Email Header and footer/ (spaces are
// percent-encoded so the URL survives every major email client).
export const EMAIL_HEADER_IMAGE = `${baseUrl}/Email%20Header%20and%20footer/Header.png`;
export const EMAIL_FOOTER_IMAGE = `${baseUrl}/Email%20Header%20and%20footer/Footer.png`;

// Width matches the 600px content column used by every email template.
const IMAGE_STYLE = 'display:block;width:100%;max-width:600px;height:auto;border:0;';

/** Raw <img> markup for the database HTML templates. */
export const emailHeaderHtml = `<img src="${EMAIL_HEADER_IMAGE}" alt="IfEHL" width="600" style="${IMAGE_STYLE}" />`;
export const emailFooterHtml = `<img src="${EMAIL_FOOTER_IMAGE}" alt="IfEHL" width="600" style="${IMAGE_STYLE}" />`;

export const emailImageStyle: CSSProperties = {
  display: 'block',
  width: '100%',
  maxWidth: '600px',
  height: 'auto',
  border: 0,
};
