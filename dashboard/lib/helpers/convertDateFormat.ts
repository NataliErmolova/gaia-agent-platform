// Simple utility to format Date object to YYYY-MM-DD without timezone conversion
export function formatDateLocal(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Simple utility to parse YYYY-MM-DD date string to Date object
export function parseDateLocal(dateString: string): Date {
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(year, month - 1, day);
}

// Format Date object to SQL timestamp format (YYYY-MM-DD HH:mm:ss)
export function formatTimestampLocal(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

// Format current date/time to SQL timestamp format
export function formatCurrentTimestamp(): string {
  return formatTimestampLocal(new Date());
}

// Format Date object to ISO string (compatible with backend parsing)
export function formatTimestampISO(date: Date): string {
  return date.toISOString();
}

// Parse various timestamp formats to Date object
export function parseTimestamp(timestampString: string): Date {
  // Handle different timestamp formats
  if (timestampString.includes('T')) {
    // ISO format
    return new Date(timestampString);
  } else if (timestampString.includes(' ')) {
    // SQL format (YYYY-MM-DD HH:mm:ss)
    const [datePart, timePart] = timestampString.split(' ');
    const [year, month, day] = datePart.split('-').map(Number);
    const [hours, minutes, seconds] = timePart.split(':').map(Number);
    return new Date(year, month - 1, day, hours, minutes, seconds);
  } else {
    // Fallback to default parsing
    return new Date(timestampString);
  }
}

// Format time to HH:mm:ss format
export function formatTimeLocal(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

// Parse time string to Date object (today's date with specified time)
export function parseTimeLocal(timeString: string): Date {
  const timeParts = timeString.split(':');
  const hours = Number(timeParts[0]);
  const minutes = Number(timeParts[1]);
  const seconds = timeParts[2] ? Number(timeParts[2]) : 0;
  const date = new Date();
  date.setHours(hours, minutes, seconds, 0);
  return date;
}

// Use local date construction to avoid timezone issues
export function createLocalDate(year: number, month: number, day: number): Date {
  return new Date(year, month - 1, day);
}

export const convertDateFormat = (date: string) => {
  if (!date) return '';

  // Check if the date is already in YYYY-MM-DD format (from DatePicker)
  if (date.match(/^\d{4}-\d{2}-\d{2}$/)) {
    // Already in correct format, just return it (no need to convert to uppercase)
    return date;
  }

  // Handle DD/MM/YYYY format (legacy format)
  if (date.includes('/')) {
    const [day, month, year] = date.split('/');
    // Use local date construction to avoid timezone issues
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }

  // Return as-is if format is unrecognized
  return date;
};
