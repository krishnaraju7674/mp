/**
 * Supabase Client — Early Sepsis Risk Prediction & CDSS
 * 
 * This module initializes the Supabase JS client.
 * Configure your Supabase credentials in the `.env` file:
 *   VITE_SUPABASE_URL=https://xxxx.supabase.co
 *   VITE_SUPABASE_ANON_KEY=eyJhbGciOiJI...
 */
import { createClient, SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';

// Read from Vite environment variables
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

// Validate configuration
export const isSupabaseConfigured = (): boolean => {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_URL.startsWith('https://'));
};

// Create the Supabase client (safe even if not configured — will just fail on calls)
export const supabase: SupabaseClient = createClient(
  SUPABASE_URL || 'https://placeholder.supabase.co',
  SUPABASE_ANON_KEY || 'placeholder-key',
  {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: {
      params: {
        eventsPerSecond: 10
      }
    },
    db: {
      schema: 'public'
    }
  }
);

/**
 * Test the Supabase connection by pinging the patients table.
 * Returns { connected: true } or { connected: false, error: string }
 */
export const testConnection = async (): Promise<{ connected: boolean; error?: string }> => {
  if (!isSupabaseConfigured()) {
    return { connected: false, error: 'Supabase URL and/or Anon Key not configured. Using demo mode.' };
  }
  try {
    const { error } = await supabase.from('patients').select('id').limit(1);
    if (error) return { connected: false, error: error.message };
    return { connected: true };
  } catch (err: any) {
    return { connected: false, error: err.message || 'Connection failed' };
  }
};

export interface TableStatus {
  name: string;
  exists: boolean;
  error?: string;
}

export interface SupabaseHealth {
  configured: boolean;
  url: string;
  projectId: string;
  sqlEditorUrl: string;
  connected: boolean;
  allTablesReady: boolean;
  tables: TableStatus[];
}

/**
 * Check health across all 5 clinical tables
 */
export const checkSupabaseHealth = async (): Promise<SupabaseHealth> => {
  const url = import.meta.env.VITE_SUPABASE_URL || '';
  const configured = isSupabaseConfigured();
  
  // Extract project ID e.g. zmasqfxvafyctvsinrfk
  let projectId = '';
  try {
    const parsed = new URL(url);
    projectId = parsed.hostname.split('.')[0] || '';
  } catch (e) {
    projectId = 'zmasqfxvafyctvsinrfk';
  }

  const sqlEditorUrl = projectId 
    ? `https://supabase.com/dashboard/project/${projectId}/sql/new`
    : 'https://supabase.com/dashboard';

  if (!configured) {
    return {
      configured: false,
      url,
      projectId,
      sqlEditorUrl,
      connected: false,
      allTablesReady: false,
      tables: []
    };
  }

  const tableNames = ['patients', 'vitals_entries', 'predictions', 'alerts', 'users'];
  const tables: TableStatus[] = [];

  for (const name of tableNames) {
    try {
      const { error } = await supabase.from(name).select('id').limit(1);
      if (error && (error.code === 'PGRST205' || error.message?.includes('schema cache') || error.message?.includes('not find the table'))) {
        tables.push({ name, exists: false, error: error.message });
      } else if (error) {
        tables.push({ name, exists: false, error: error.message });
      } else {
        tables.push({ name, exists: true });
      }
    } catch (err: any) {
      tables.push({ name, exists: false, error: err.message });
    }
  }

  const allTablesReady = tables.length > 0 && tables.every(t => t.exists);
  const connected = tables.some(t => t.exists) || tables.every(t => t.error?.includes('schema cache'));

  return {
    configured: true,
    url,
    projectId,
    sqlEditorUrl,
    connected,
    allTablesReady,
    tables
  };
};

/**
 * Subscribe to real-time changes on a table.
 * Returns a cleanup function.
 */
export const subscribeToTable = (
  table: string,
  callback: (payload: any) => void
): RealtimeChannel => {
  const channel = supabase
    .channel(`realtime-${table}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      (payload) => callback(payload)
    )
    .subscribe();

  return channel;
};

export default supabase;
