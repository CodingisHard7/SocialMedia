// Shared labels. Launch platforms only; more come later.
export const PLATFORMS = ['instagram', 'facebook', 'linkedin', 'tiktok'];
export const PLATFORM_LABEL = { instagram: 'Instagram', facebook: 'Facebook', linkedin: 'LinkedIn', tiktok: 'TikTok' };
export const PLATFORM_SHORT = { instagram: 'IG', facebook: 'FB', linkedin: 'LI', tiktok: 'TT' };
// Caption length limits per platform.
export const CAPTION_LIMIT = { instagram: 2200, facebook: 5000, linkedin: 3000, tiktok: 2200 };

export const FORMATS = ['single_image', 'carousel', 'reel', 'story', 'video'];
export const FORMAT_LABEL = { single_image: 'Single image', carousel: 'Carousel', reel: 'Reel', story: 'Story', video: 'Video' };
export const VIDEO_FORMATS = ['reel', 'story', 'video'];

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const DAY_LABEL = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

export const TIMEZONES = [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles',
  'America/Anchorage', 'Pacific/Honolulu', 'America/Toronto', 'America/Sao_Paulo', 'Europe/London',
  'Europe/Lisbon', 'Europe/Madrid', 'Europe/Paris', 'Europe/Berlin', 'Asia/Jerusalem', 'Asia/Dubai',
  'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney',
];
export const timezoneLabel = (tz) => String(tz || '').split('/').pop().replace(/_/g, ' ');
